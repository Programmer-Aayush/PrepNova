import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AiAnalysisProgressModal } from '@/components/AiAnalysisProgressModal';
import { AiConsentModal } from '@/components/AiConsentModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ExtractionStatusBadge } from '@/components/ExtractionStatusBadge';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SubjectPyqCard } from '@/components/SubjectPyqCard';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { createUniqueId } from '@/services/academicPresetService';
import {
  pickAndProcessPdfDocument,
  retryStoredPdfExtraction,
} from '@/services/documentManagerService';
import {
  analyzeSubjectPyqsWithGemini,
  GeminiBackendError,
} from '@/services/geminiBackendService';
import { formatFileSize } from '@/services/pdfPickerService';
import {
  deleteSubjectPyqDocument,
  getInitializedAcademicState,
  removeSubjectSyllabusPdf,
  runOfflineFallbackSubjectAnalysis,
  saveSubjectAiAnalysisResult,
  saveSubjectSyllabusDocument,
  skipSubjectSyllabus,
  upsertSubjectPyqDocument,
} from '@/services/subjectService';
import {
  loadUserPreferences,
  updateAiPreferences,
} from '@/storage/preferencesStorage';
import {
  AnalysisMode,
  CombinedSyllabusDocument,
  ExtractionStatus,
  PyqDocument,
  Subject,
  SubjectAiAnalysisResult,
  SyllabusDocument,
} from '@/types/planner';

export function SubjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useAppTheme();

  const [subject, setSubject] = useState<Subject | null>(null);
  const [syllabusDoc, setSyllabusDoc] = useState<SyllabusDocument | null>(null);
  const [syllabusText, setSyllabusText] = useState('');
  const [pyqDrafts, setPyqDrafts] = useState<PyqDocument[]>([]);

  const [loading, setLoading] = useState(true);
  const [syllabusBusy, setSyllabusBusy] = useState(false);
  const [syllabusProgressMsg, setSyllabusProgressMsg] = useState<string | null>(
    null
  );
  const [syllabusStatusOverride, setSyllabusStatusOverride] =
    useState<ExtractionStatus | null>(null);

  const [busyPyqId, setBusyPyqId] = useState<string | null>(null);
  const [pyqProgressMsg, setPyqProgressMsg] = useState<string | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [combinedSyllabus, setCombinedSyllabus] =
    useState<CombinedSyllabusDocument | null>(null);
  const [savedAiAnalysis, setSavedAiAnalysis] =
    useState<SubjectAiAnalysisResult | null>(null);
  const [consentVisible, setConsentVisible] = useState(false);
  const [progressVisible, setProgressVisible] = useState(false);
  const [progressStageIndex, setProgressStageIndex] = useState(0);
  const [progressStageMessage, setProgressStageMessage] = useState(
    'Preparing PDFs...'
  );
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmRemoveSyllabusPdf, setConfirmRemoveSyllabusPdf] =
    useState(false);
  const [pendingDeletePyq, setPendingDeletePyq] = useState<PyqDocument | null>(
    null
  );

  const loadSubjectWorkspace = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const state = await getInitializedAcademicState();
      const foundSubject = state.subjects.find((s) => s.id === id) ?? null;
      const foundSyl =
        state.syllabusDocs.find((d) => d.subjectId === id) ?? null;
      const foundPyqs = state.pyqDocs.filter((d) => d.subjectId === id);
      const foundCombined = foundSubject
        ? state.combinedSyllabi.find(
            (c) => c.profileId === foundSubject.profileId
          ) ?? null
        : null;

      setSubject(foundSubject);
      setSyllabusDoc(foundSyl);
      setSyllabusText(foundSyl?.extractedText ?? '');
      setPyqDrafts(foundPyqs);
      setCombinedSyllabus(foundCombined);
      setSavedAiAnalysis(
        foundSubject ? state.subjectAiAnalyses[foundSubject.id] ?? null : null
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadSubjectWorkspace();
    }, [loadSubjectWorkspace])
  );

  const handleUploadSyllabusPdf = async () => {
    if (!subject) {
      return;
    }

    const targetDocId = syllabusDoc?.id ?? createUniqueId('syl');
    setSyllabusBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const outcome = await pickAndProcessPdfDocument({
        subjectId: subject.id,
        docId: targetDocId,
        previousFileUri: syllabusDoc?.localFileUri,
        onProgress: (progress) => {
          setSyllabusStatusOverride(progress.status);
          setSyllabusProgressMsg(progress.message);
        },
      });

      if (outcome.canceled) {
        return;
      }

      if (outcome.error) {
        // Preserve existing syllabus if replacement upload/validation fails.
        setErrorMessage(outcome.error);
        return;
      }

      const nextText =
        outcome.extractedText && outcome.extractedText.trim().length > 0
          ? outcome.extractedText
          : syllabusText;

      const nextState = await saveSubjectSyllabusDocument(subject.id, {
        id: targetDocId,
        originalFileName: outcome.fileName ?? '',
        localFileUri: outcome.localFileUri ?? '',
        extractedText: nextText,
        extractionStatus: outcome.extractionStatus ?? 'extraction_completed',
        extractionMessage: outcome.extractionMessage,
        fileSize: outcome.fileSize ?? 0,
        pageCount: outcome.pageCount,
        documentHash: outcome.documentHash,
        pdfClassification: outcome.pdfClassification,
        sourceType: 'subject_pdf',
        isSkipped: false,
      });

      const updatedSyl =
        nextState.syllabusDocs.find((d) => d.subjectId === subject.id) ?? null;
      setSyllabusDoc(updatedSyl);
      setSyllabusText(updatedSyl?.extractedText ?? '');

      if (outcome.extractionStatus === 'extraction_completed') {
        setStatusMessage(
          `Syllabus PDF uploaded and text extracted (${outcome.pageCount ?? 1} page(s)).`
        );
      } else {
        setStatusMessage(
          outcome.extractionMessage ??
            'Syllabus PDF saved. Review or enter text manually below.'
        );
      }
    } finally {
      setSyllabusBusy(false);
      setSyllabusProgressMsg(null);
      setSyllabusStatusOverride(null);
    }
  };

  const handleRetrySyllabusExtraction = async () => {
    if (!subject || !syllabusDoc?.localFileUri) {
      return;
    }

    setSyllabusBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const outcome = await retryStoredPdfExtraction({
        subjectId: subject.id,
        docId: syllabusDoc.id,
        originalFileName: syllabusDoc.originalFileName,
        localFileUri: syllabusDoc.localFileUri,
        onProgress: (progress) => {
          setSyllabusStatusOverride(progress.status);
          setSyllabusProgressMsg(progress.message);
        },
      });

      if (outcome.error) {
        setErrorMessage(outcome.error);
        return;
      }

      const nextText =
        outcome.extractedText && outcome.extractedText.trim().length > 0
          ? outcome.extractedText
          : syllabusText;

      const nextState = await saveSubjectSyllabusDocument(subject.id, {
        id: syllabusDoc.id,
        originalFileName: syllabusDoc.originalFileName,
        localFileUri: syllabusDoc.localFileUri,
        extractedText: nextText,
        extractionStatus: outcome.extractionStatus ?? 'needs_manual_review',
        extractionMessage: outcome.extractionMessage,
        fileSize: syllabusDoc.fileSize,
        pageCount: outcome.pageCount ?? syllabusDoc.pageCount,
      });

      const updatedSyl =
        nextState.syllabusDocs.find((d) => d.subjectId === subject.id) ?? null;
      setSyllabusDoc(updatedSyl);
      setSyllabusText(updatedSyl?.extractedText ?? '');
      setStatusMessage(
        outcome.extractionMessage ?? 'Syllabus extraction retried.'
      );
    } finally {
      setSyllabusBusy(false);
      setSyllabusProgressMsg(null);
      setSyllabusStatusOverride(null);
    }
  };

  const handleSaveManualSyllabusText = async () => {
    if (!subject) {
      return;
    }
    if (!syllabusText.trim()) {
      setErrorMessage('Enter or paste syllabus text before saving.');
      return;
    }

    setErrorMessage(null);
    const nextState = await saveSubjectSyllabusDocument(subject.id, {
      id: syllabusDoc?.id,
      originalFileName: syllabusDoc?.originalFileName ?? '',
      localFileUri: syllabusDoc?.localFileUri ?? '',
      extractedText: syllabusText.trim(),
      extractionStatus: syllabusDoc?.localFileUri
        ? syllabusDoc.extractionStatus
        : 'manual_entry',
      extractionMessage: syllabusDoc?.extractionMessage,
      fileSize: syllabusDoc?.fileSize ?? 0,
      pageCount: syllabusDoc?.pageCount,
    });

    const updatedSyl =
      nextState.syllabusDocs.find((d) => d.subjectId === subject.id) ?? null;
    setSyllabusDoc(updatedSyl);
    setStatusMessage(`${subject.shortCode} syllabus saved.`);
  };

  const handleConfirmRemoveSyllabusPdf = async () => {
    setConfirmRemoveSyllabusPdf(false);
    if (!subject) {
      return;
    }
    const nextState = await removeSubjectSyllabusPdf(subject.id, true);
    const updatedSyl =
      nextState.syllabusDocs.find((d) => d.subjectId === subject.id) ?? null;
    setSyllabusDoc(updatedSyl);
    setSyllabusText(updatedSyl?.extractedText ?? '');
    setStatusMessage('Syllabus PDF removed. Saved text was preserved.');
  };

  const handleUploadNewPyqPdf = async () => {
    if (!subject) {
      return;
    }

    const newPaperId = createUniqueId('pyqdoc');
    setBusyPyqId(newPaperId);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const outcome = await pickAndProcessPdfDocument({
        subjectId: subject.id,
        docId: newPaperId,
        onProgress: (progress) => setPyqProgressMsg(progress.message),
      });

      if (outcome.canceled) {
        return;
      }

      if (outcome.error) {
        setErrorMessage(outcome.error);
        return;
      }

      const fileName = outcome.fileName ?? 'PYQ Paper.pdf';
      const guessedYear = fileName.match(/\b(19|20)\d{2}\b/)?.[0] ?? '';
      const cleanTitle = fileName.replace(/\.pdf$/i, '');

      const nextState = await upsertSubjectPyqDocument(subject.id, {
        id: newPaperId,
        examYear: guessedYear,
        paperTitle: cleanTitle || 'End Semester Examination',
        originalFileName: fileName,
        localFileUri: outcome.localFileUri ?? '',
        extractedText: outcome.extractedText ?? '',
        extractionStatus: outcome.extractionStatus ?? 'pdf_selected',
        extractionMessage: outcome.extractionMessage,
        fileSize: outcome.fileSize ?? 0,
        pageCount: outcome.pageCount,
        documentHash: outcome.documentHash,
        pdfClassification: outcome.pdfClassification,
      });

      setPyqDrafts(nextState.pyqDocs.filter((d) => d.subjectId === subject.id));
      setStatusMessage(
        outcome.extractionStatus === 'extraction_completed'
          ? `Uploaded "${fileName}" and extracted questions.`
          : outcome.extractionMessage ?? `Uploaded "${fileName}".`
      );
    } finally {
      setBusyPyqId(null);
      setPyqProgressMsg(null);
    }
  };

  const handleAddManualPyq = () => {
    if (!subject) {
      return;
    }
    const now = new Date().toISOString();
    const draft: PyqDocument = {
      id: createUniqueId('pyqdoc'),
      subjectId: subject.id,
      examYear: '',
      paperTitle: '',
      originalFileName: '',
      localFileUri: '',
      extractedText: '',
      extractionStatus: 'manual_entry',
      fileSize: 0,
      uploadedAt: now,
      updatedAt: now,
    };
    setPyqDrafts((prev) => [draft, ...prev]);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const handleReplacePyqPdf = async (paper: PyqDocument) => {
    if (!subject) {
      return;
    }

    setBusyPyqId(paper.id);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const outcome = await pickAndProcessPdfDocument({
        subjectId: subject.id,
        docId: paper.id,
        previousFileUri: paper.localFileUri,
        onProgress: (progress) => setPyqProgressMsg(progress.message),
      });

      if (outcome.canceled) {
        return;
      }

      if (outcome.error) {
        // Preserve existing paper data on replacement failure.
        setErrorMessage(outcome.error);
        return;
      }

      const fileName = outcome.fileName ?? paper.originalFileName;
      const guessedYear =
        paper.examYear || fileName.match(/\b(19|20)\d{2}\b/)?.[0] || '';
      const nextTitle =
        paper.paperTitle || fileName.replace(/\.pdf$/i, '') || 'PYQ Paper';

      const nextState = await upsertSubjectPyqDocument(subject.id, {
        id: paper.id,
        examYear: guessedYear,
        paperTitle: nextTitle,
        originalFileName: fileName,
        localFileUri: outcome.localFileUri ?? paper.localFileUri,
        extractedText:
          outcome.extractedText && outcome.extractedText.trim().length > 0
            ? outcome.extractedText
            : paper.extractedText,
        extractionStatus: outcome.extractionStatus ?? 'pdf_selected',
        extractionMessage: outcome.extractionMessage,
        fileSize: outcome.fileSize ?? paper.fileSize,
        pageCount: outcome.pageCount ?? paper.pageCount,
        documentHash: outcome.documentHash ?? paper.documentHash,
        pdfClassification: outcome.pdfClassification ?? paper.pdfClassification,
      });

      setPyqDrafts(nextState.pyqDocs.filter((d) => d.subjectId === subject.id));
      setStatusMessage(
        outcome.extractionMessage ?? `Updated PDF for ${nextTitle}.`
      );
    } finally {
      setBusyPyqId(null);
      setPyqProgressMsg(null);
    }
  };

  const handleRetryPyqExtraction = async (paper: PyqDocument) => {
    if (!subject || !paper.localFileUri) {
      return;
    }

    setBusyPyqId(paper.id);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const outcome = await retryStoredPdfExtraction({
        subjectId: subject.id,
        docId: paper.id,
        originalFileName: paper.originalFileName,
        localFileUri: paper.localFileUri,
        onProgress: (progress) => setPyqProgressMsg(progress.message),
      });

      if (outcome.error) {
        setErrorMessage(outcome.error);
        return;
      }

      const nextState = await upsertSubjectPyqDocument(subject.id, {
        id: paper.id,
        examYear: paper.examYear,
        paperTitle: paper.paperTitle,
        originalFileName: paper.originalFileName,
        localFileUri: paper.localFileUri,
        extractedText:
          outcome.extractedText && outcome.extractedText.trim().length > 0
            ? outcome.extractedText
            : paper.extractedText,
        extractionStatus: outcome.extractionStatus ?? 'needs_manual_review',
        extractionMessage: outcome.extractionMessage,
        fileSize: paper.fileSize,
        pageCount: outcome.pageCount ?? paper.pageCount,
      });

      setPyqDrafts(nextState.pyqDocs.filter((d) => d.subjectId === subject.id));
      setStatusMessage(
        outcome.extractionMessage ?? 'PYQ extraction retried.'
      );
    } finally {
      setBusyPyqId(null);
      setPyqProgressMsg(null);
    }
  };

  const handleSavePyqPaper = async (paper: PyqDocument) => {
    if (!subject) {
      return;
    }

    if (!paper.paperTitle.trim() && !paper.examYear.trim()) {
      setErrorMessage('Enter an exam year or paper title before saving.');
      return;
    }
    if (!paper.extractedText.trim() && !paper.localFileUri) {
      setErrorMessage('Upload a PYQ PDF or paste question paper text.');
      return;
    }

    setErrorMessage(null);
    const nextState = await upsertSubjectPyqDocument(subject.id, {
      id: paper.id,
      examYear: paper.examYear,
      paperTitle: paper.paperTitle || `${paper.examYear} Question Paper`,
      originalFileName: paper.originalFileName,
      localFileUri: paper.localFileUri,
      extractedText: paper.extractedText.trim(),
      extractionStatus: paper.localFileUri
        ? paper.extractionStatus
        : 'manual_entry',
      extractionMessage: paper.extractionMessage,
      fileSize: paper.fileSize,
      pageCount: paper.pageCount,
    });

    setPyqDrafts(nextState.pyqDocs.filter((d) => d.subjectId === subject.id));
    setStatusMessage('PYQ paper saved.');
  };

  const handleConfirmDeletePyq = async () => {
    if (!subject || !pendingDeletePyq) {
      return;
    }
    const target = pendingDeletePyq;
    setPendingDeletePyq(null);

    // If unsaved manual draft, just remove from state.
    const state = await getInitializedAcademicState();
    const existsInStorage = state.pyqDocs.some((d) => d.id === target.id);
    if (existsInStorage) {
      const next = await deleteSubjectPyqDocument(subject.id, target.id);
      setPyqDrafts(next.pyqDocs.filter((d) => d.subjectId === subject.id));
    } else {
      setPyqDrafts((prev) => prev.filter((d) => d.id !== target.id));
    }
    setStatusMessage('PYQ paper deleted.');
  };

  const getCombinedMappingForSubject = (): string => {
    if (!subject || !combinedSyllabus) return '';
    return (
      combinedSyllabus.mappings.find((m) => m.subjectId === subject.id)
        ?.extractedSyllabusText ?? ''
    );
  };

  const resolveAnalysisMode = (): AnalysisMode => {
    const combinedText = getCombinedMappingForSubject();
    if (
      syllabusDoc?.sourceType === 'combined_syllabus' &&
      !syllabusDoc?.isSkipped &&
      (syllabusText.trim() || combinedText.trim())
    ) {
      return 'combined_syllabus_pyq';
    }
    if (
      !syllabusDoc?.isSkipped &&
      (syllabusText.trim().length > 0 || Boolean(syllabusDoc?.localFileUri))
    ) {
      return 'subject_syllabus_pyq';
    }
    return 'pyq_only';
  };

  const handleSkipSyllabusForNow = async () => {
    if (!subject) return;
    setErrorMessage(null);
    const nextState = await skipSubjectSyllabus(subject.id);
    const updatedSyl =
      nextState.syllabusDocs.find((d) => d.subjectId === subject.id) ?? null;
    setSyllabusDoc(updatedSyl);
    setSyllabusText('');
    setStatusMessage(
      'Syllabus skipped — you can analyze previous-year question papers without uploading a syllabus.'
    );
  };

  const getUsablePyqDrafts = (): PyqDocument[] => {
    return pyqDrafts.filter(
      (p) => Boolean(p.localFileUri) || p.extractedText.trim().length > 0
    );
  };

  const handleRunLocalFallback = async () => {
    if (!subject) return;
    setProgressVisible(false);
    setAnalyzing(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const { aiResult } = await runOfflineFallbackSubjectAnalysis({
        subjectId: subject.id,
        analysisMode: resolveAnalysisMode(),
      });
      setSavedAiAnalysis(aiResult);
      setStatusMessage(
        `Offline local analysis finished (${aiResult.topics.length} topic(s)).`
      );
      router.push({
        pathname: '/analysis-results',
        params: { subjectId: subject.id },
      });
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Add at least one PYQ with readable text for offline local analysis, or use AI analysis for scanned PDFs.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const executeGeminiAnalysis = async () => {
    if (!subject) return;
    const usablePyqs = getUsablePyqDrafts();
    if (usablePyqs.length === 0) {
      setErrorMessage(
        `Upload at least one ${subject.shortCode} PYQ PDF or paste question paper text first.`
      );
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setAiErrorMessage(null);
    setProgressStageIndex(0);
    setProgressStageMessage('Preparing PDFs & paper metadata...');
    setProgressVisible(true);

    const stageTimer = setInterval(() => {
      setProgressStageIndex((prev) => (prev < 4 ? prev + 1 : prev));
    }, 1800);

    try {
      const mode = resolveAnalysisMode();
      const { analysis } = await analyzeSubjectPyqsWithGemini({
        subject,
        analysisMode: mode,
        syllabusDoc: syllabusDoc
          ? { ...syllabusDoc, extractedText: syllabusText.trim() }
          : syllabusText.trim()
            ? {
                id: createUniqueId('syl'),
                subjectId: subject.id,
                originalFileName: '',
                localFileUri: '',
                extractedText: syllabusText.trim(),
                extractionStatus: 'manual_entry',
                fileSize: 0,
                uploadedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              }
            : null,
        combinedMappedSyllabusText: getCombinedMappingForSubject(),
        pyqDocs: usablePyqs,
        signal: controller.signal,
        onStageChange: (msg) => {
          setProgressStageMessage(msg);
          setProgressStageIndex((prev) => Math.max(prev, 1));
        },
      });

      clearInterval(stageTimer);
      setProgressStageIndex(5);
      setProgressStageMessage('Saving structured analysis results...');

      const nextState = await saveSubjectAiAnalysisResult(subject.id, analysis);
      setPyqDrafts(nextState.pyqDocs.filter((d) => d.subjectId === subject.id));
      setSavedAiAnalysis(
        nextState.subjectAiAnalyses[subject.id] ?? analysis
      );
      setProgressVisible(false);
      setStatusMessage(
        `AI analyzed ${analysis.papersAnalyzed} PYQ paper(s) and found ${analysis.topics.length} repeated topic(s).`
      );
      router.push({
        pathname: '/analysis-results',
        params: { subjectId: subject.id },
      });
    } catch (error) {
      clearInterval(stageTimer);
      if (
        error instanceof GeminiBackendError &&
        error.code === 'CANCELLED'
      ) {
        setProgressVisible(false);
        setStatusMessage('AI analysis cancelled.');
        return;
      }
      setAiErrorMessage(
        error instanceof Error
          ? error.message
          : 'AI analysis could not finish. Try again or use Offline Local Analysis.'
      );
    }
  };

  const handleAnalyzeWithGeminiPress = async () => {
    if (!subject) return;
    setErrorMessage(null);
    const usablePyqs = getUsablePyqDrafts();
    if (usablePyqs.length === 0) {
      setErrorMessage(
        `Upload at least one ${subject.shortCode} PYQ PDF or paste question paper text first. Syllabus is optional.`
      );
      return;
    }

    const prefs = await loadUserPreferences();
    if (prefs.aiConsentAccepted) {
      await executeGeminiAnalysis();
    } else {
      setConsentVisible(true);
    }
  };

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/subjects');
    }
  };

  const displaySyllabusStatus: ExtractionStatus =
    syllabusStatusOverride ?? syllabusDoc?.extractionStatus ?? 'manual_entry';

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <View
        style={[styles.topBar, { borderBottomColor: colors.borderWarm }]}
      >
        <Pressable
          onPress={handleGoBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={8}
          style={[
            styles.backButton,
            {
              backgroundColor: colors.card,
              borderColor: colors.borderWarm,
            },
          ]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>

        <View style={styles.topTitleWrap}>
          <Text
            style={[styles.topCode, { color: colors.orange }]}
            numberOfLines={1}
          >
            {subject ? `${subject.shortCode} – ${subject.name}` : 'Subject'}
          </Text>
          {subject ? (
            <Text style={[styles.topSub, { color: colors.textSecondary }]}>
              {subject.academicYear} • {subject.semester}
            </Text>
          ) : null}
        </View>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.orange} />
        </View>
      ) : !subject ? (
        <View style={styles.centered}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Subject Not Found
          </Text>
          <PrimaryButton
            label="Back to My Subjects"
            onPress={() => router.replace('/subjects')}
          />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {errorMessage ? (
              <View
                style={[
                  styles.banner,
                  {
                    backgroundColor: colors.dangerSoft,
                    borderColor: colors.danger,
                  },
                ]}
              >
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
                <Text style={[styles.bannerText, { color: colors.danger }]}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {statusMessage ? (
              <View
                style={[
                  styles.banner,
                  {
                    backgroundColor: colors.successSoft,
                    borderColor: colors.success,
                  },
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color={colors.success}
                />
                <Text style={[styles.bannerText, { color: colors.success }]}>
                  {statusMessage}
                </Text>
              </View>
            ) : null}

            {/* SECTION A: SYLLABUS (OPTIONAL) */}
            <View style={styles.sectionHeadingRow}>
              <View style={styles.sectionTitleWithBadge}>
                <View>
                  <Text style={[styles.sectionEyebrow, { color: colors.orange }]}>
                    SECTION A
                  </Text>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Syllabus
                  </Text>
                </View>
                <View
                  style={[
                    styles.optionalBadge,
                    { backgroundColor: colors.lightOrangeSoft },
                  ]}
                >
                  <Text
                    style={[styles.optionalBadgeText, { color: colors.orange }]}
                  >
                    OPTIONAL
                  </Text>
                </View>
              </View>
            </View>

            <View
              style={[
                styles.card,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <View style={styles.cardTopRow}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  {subject.shortCode} Syllabus (3 Options)
                </Text>
                <ExtractionStatusBadge status={displaySyllabusStatus} />
              </View>

              <View style={styles.syllabusModeRow}>
                <Pressable
                  onPress={handleUploadSyllabusPdf}
                  disabled={syllabusBusy}
                  style={[
                    styles.syllabusOptionChip,
                    {
                      backgroundColor:
                        syllabusDoc?.sourceType === 'subject_pdf'
                          ? colors.lightOrangeSoft
                          : colors.inputBg,
                      borderColor:
                        syllabusDoc?.sourceType === 'subject_pdf'
                          ? colors.orange
                          : colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons
                    name="document-text-outline"
                    size={15}
                    color={colors.orange}
                  />
                  <Text style={[styles.syllabusOptionText, { color: colors.text }]}>
                    Upload Subject Syllabus PDF
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => router.push('/combined-syllabus')}
                  style={[
                    styles.syllabusOptionChip,
                    {
                      backgroundColor:
                        syllabusDoc?.sourceType === 'combined_syllabus'
                          ? colors.lightOrangeSoft
                          : colors.inputBg,
                      borderColor:
                        syllabusDoc?.sourceType === 'combined_syllabus'
                          ? colors.orange
                          : colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons
                    name="layers-outline"
                    size={15}
                    color={colors.orange}
                  />
                  <Text style={[styles.syllabusOptionText, { color: colors.text }]}>
                    Upload Combined Semester Syllabus
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleSkipSyllabusForNow}
                  style={[
                    styles.syllabusOptionChip,
                    {
                      backgroundColor: syllabusDoc?.isSkipped
                        ? colors.lightOrangeSoft
                        : colors.inputBg,
                      borderColor: syllabusDoc?.isSkipped
                        ? colors.orange
                        : colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons
                    name="play-skip-forward-outline"
                    size={15}
                    color={colors.orange}
                  />
                  <Text style={[styles.syllabusOptionText, { color: colors.text }]}>
                    Skip Syllabus for Now
                  </Text>
                </Pressable>
              </View>

              {syllabusDoc?.isSkipped || !syllabusText.trim() ? (
                <Text
                  style={[styles.skipNotice, { color: colors.textSecondary }]}
                >
                  You can analyze previous-year question papers without uploading
                  a syllabus.
                </Text>
              ) : null}

              <View
                style={[
                  styles.pdfBox,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                {syllabusDoc?.originalFileName || syllabusDoc?.localFileUri ? (
                  <View style={styles.pdfInfoRow}>
                    <Ionicons
                      name="document-attach"
                      size={20}
                      color={colors.orange}
                    />
                    <View style={styles.pdfMeta}>
                      <Text
                        style={[styles.pdfFileName, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {syllabusDoc.originalFileName || 'Syllabus.pdf'}
                      </Text>
                      <Text
                        style={[
                          styles.pdfSub,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {formatFileSize(syllabusDoc.fileSize)}
                        {syllabusDoc.pageCount
                          ? ` • ${syllabusDoc.pageCount} page(s)`
                          : ''}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <Text
                    style={[styles.noPdfText, { color: colors.textSecondary }]}
                  >
                    Upload a syllabus PDF (up to 25 MB) or type/paste syllabus
                    units below.
                  </Text>
                )}

                {syllabusBusy ? (
                  <View style={styles.progressRow}>
                    <ActivityIndicator size="small" color={colors.orange} />
                    <Text
                      style={[styles.progressText, { color: colors.orange }]}
                    >
                      {syllabusProgressMsg || 'Processing syllabus PDF...'}
                    </Text>
                  </View>
                ) : null}

                {syllabusDoc?.extractionMessage ? (
                  <Text
                    style={[
                      styles.extractionHint,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {syllabusDoc.extractionMessage}
                  </Text>
                ) : null}

                <View style={styles.pdfActionsRow}>
                  <Pressable
                    onPress={handleUploadSyllabusPdf}
                    disabled={syllabusBusy}
                    style={[
                      styles.pdfActionBtn,
                      { backgroundColor: colors.orange },
                    ]}
                  >
                    <Ionicons
                      name="cloud-upload-outline"
                      size={15}
                      color="#FFFFFF"
                    />
                    <Text style={styles.pdfActionPrimaryText}>
                      {syllabusDoc?.localFileUri
                        ? 'Replace PDF'
                        : 'Upload Syllabus PDF'}
                    </Text>
                  </Pressable>

                  {syllabusDoc?.localFileUri ? (
                    <>
                      <Pressable
                        onPress={handleRetrySyllabusExtraction}
                        disabled={syllabusBusy}
                        style={[
                          styles.pdfActionBtn,
                          {
                            backgroundColor: colors.card,
                            borderWidth: 1,
                            borderColor: colors.borderWarm,
                          },
                        ]}
                      >
                        <Ionicons
                          name="refresh-outline"
                          size={14}
                          color={colors.text}
                        />
                        <Text
                          style={[
                            styles.pdfActionText,
                            { color: colors.text },
                          ]}
                        >
                          Retry
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => setConfirmRemoveSyllabusPdf(true)}
                        disabled={syllabusBusy}
                        style={[
                          styles.pdfActionBtn,
                          { backgroundColor: colors.dangerSoft },
                        ]}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={14}
                          color={colors.danger}
                        />
                        <Text
                          style={[
                            styles.pdfActionText,
                            { color: colors.danger },
                          ]}
                        >
                          Remove PDF
                        </Text>
                      </Pressable>
                    </>
                  ) : null}
                </View>
              </View>

              <Text style={[styles.label, { color: colors.text }]}>
                Extracted / Manual Syllabus Text
              </Text>
              <TextInput
                value={syllabusText}
                onChangeText={setSyllabusText}
                placeholder={`Paste or review ${subject.shortCode} syllabus units and topics...`}
                placeholderTextColor={colors.textSecondary}
                multiline
                textAlignVertical="top"
                style={[
                  styles.syllabusInput,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              <PrimaryButton
                label="Save Syllabus Text"
                icon="checkmark-circle-outline"
                variant="secondary"
                onPress={handleSaveManualSyllabusText}
                disabled={syllabusBusy}
              />
            </View>

            {/* SECTION B: PREVIOUS YEAR QUESTION PAPERS */}
            <View style={styles.sectionHeadingRow}>
              <Text style={[styles.sectionEyebrow, { color: colors.orange }]}>
                SECTION B
              </Text>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Previous Year Question Papers ({pyqDrafts.length})
              </Text>
            </View>

            <View style={styles.pyqTopActions}>
              <PrimaryButton
                label="Upload PYQ PDF"
                icon="cloud-upload-outline"
                onPress={handleUploadNewPyqPdf}
                loading={busyPyqId !== null && !pyqDrafts.some((p) => p.id === busyPyqId)}
                style={styles.flex}
              />
              <PrimaryButton
                label="Add Another PYQ"
                icon="add-outline"
                variant="outline"
                onPress={handleAddManualPyq}
                style={styles.flex}
              />
            </View>

            {pyqDrafts.length === 0 ? (
              <View
                style={[
                  styles.emptyPyqCard,
                  CardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                <Ionicons
                  name="documents-outline"
                  size={28}
                  color={colors.orange}
                />
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  No {subject.shortCode} PYQs Yet
                </Text>
                <Text
                  style={[styles.emptyBody, { color: colors.textSecondary }]}
                >
                  Upload one or more PYQ PDFs for {subject.shortCode} or tap
                  &quot;Add Another PYQ&quot; to enter questions manually.
                </Text>
              </View>
            ) : (
              <View style={styles.pyqList}>
                {pyqDrafts.map((paper, index) => (
                  <SubjectPyqCard
                    key={paper.id}
                    index={index}
                    paper={paper}
                    busy={busyPyqId === paper.id}
                    progressMessage={
                      busyPyqId === paper.id ? pyqProgressMsg : null
                    }
                    onChangeYear={(pid, examYear) =>
                      setPyqDrafts((prev) =>
                        prev.map((d) =>
                          d.id === pid ? { ...d, examYear } : d
                        )
                      )
                    }
                    onChangeTitle={(pid, paperTitle) =>
                      setPyqDrafts((prev) =>
                        prev.map((d) =>
                          d.id === pid ? { ...d, paperTitle } : d
                        )
                      )
                    }
                    onChangeText={(pid, extractedText) =>
                      setPyqDrafts((prev) =>
                        prev.map((d) =>
                          d.id === pid ? { ...d, extractedText } : d
                        )
                      )
                    }
                    onUploadOrReplacePdf={handleReplacePyqPdf}
                    onRetryExtraction={handleRetryPyqExtraction}
                    onSavePaper={handleSavePyqPaper}
                    onDelete={(item) => setPendingDeletePyq(item)}
                  />
                ))}
              </View>
            )}

            {/* Pre-flight Analysis & Action Card */}
            <View
              style={[
                styles.card,
                CardShadow,
                { backgroundColor: colors.card, borderColor: colors.borderWarm },
              ]}
            >
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Analyze {subject.shortCode} PYQs
              </Text>
              <Text style={[styles.noPdfText, { color: colors.textSecondary }]}>
                Subject: {subject.shortCode} – {subject.name}
                {'\n'}PYQs ready: {getUsablePyqDrafts().length} paper(s)
                {pyqDrafts.some((p) => p.examYear.trim())
                  ? ` (${Array.from(
                      new Set(
                        pyqDrafts.map((p) => p.examYear.trim()).filter(Boolean)
                      )
                    ).join(', ')})`
                  : ''}
                {'\n'}Mode:{' '}
                {resolveAnalysisMode() === 'pyq_only'
                  ? 'PYQ-Only Analysis (Syllabus skipped/optional)'
                  : resolveAnalysisMode() === 'combined_syllabus_pyq'
                    ? 'Combined Semester Syllabus + PYQs'
                    : 'Subject Syllabus + PYQs'}
              </Text>

              <PrimaryButton
                label="Analyze PYQs with AI"
                icon="sparkles-outline"
                onPress={handleAnalyzeWithGeminiPress}
                loading={analyzing}
              />

              {savedAiAnalysis ? (
                <PrimaryButton
                  label="View Latest Analysis Results"
                  icon="analytics-outline"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/analysis-results',
                      params: { subjectId: subject.id },
                    })
                  }
                />
              ) : null}

              <PrimaryButton
                label="Run Offline Local Analysis (Text Only)"
                icon="hardware-chip-outline"
                variant="outline"
                onPress={handleRunLocalFallback}
                disabled={analyzing}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <AiConsentModal
        visible={consentVisible}
        subjectLabel={subject ? `${subject.shortCode} – ${subject.name}` : ''}
        paperCount={getUsablePyqDrafts().length}
        hasSyllabusContext={resolveAnalysisMode() !== 'pyq_only'}
        onAcceptGemini={async () => {
          setConsentVisible(false);
          await updateAiPreferences({
            aiConsentAccepted: true,
            aiConsentAcceptedAt: new Date().toISOString(),
          });
          await executeGeminiAnalysis();
        }}
        onUseLocalFallback={async () => {
          setConsentVisible(false);
          await handleRunLocalFallback();
        }}
        onCancel={() => setConsentVisible(false)}
      />

      <AiAnalysisProgressModal
        visible={progressVisible}
        subjectLabel={subject?.shortCode ?? ''}
        activeStageIndex={progressStageIndex}
        stageMessage={progressStageMessage}
        errorMessage={aiErrorMessage}
        canOfferLocalFallback
        onCancel={() => {
          abortControllerRef.current?.abort();
          setProgressVisible(false);
        }}
        onFallbackLocal={handleRunLocalFallback}
        onRetry={() => {
          setAiErrorMessage(null);
          executeGeminiAnalysis();
        }}
      />

      <ConfirmDialog
        visible={confirmRemoveSyllabusPdf}
        title="Remove Syllabus PDF?"
        message="This deletes the stored PDF file for this subject while keeping your edited syllabus text."
        confirmLabel="Remove PDF"
        destructive
        onConfirm={handleConfirmRemoveSyllabusPdf}
        onCancel={() => setConfirmRemoveSyllabusPdf(false)}
      />

      <ConfirmDialog
        visible={pendingDeletePyq !== null}
        title="Delete PYQ Paper?"
        message={`Delete "${
          pendingDeletePyq?.paperTitle ||
          pendingDeletePyq?.examYear ||
          'this PYQ paper'
        }" and its attached PDF from ${subject?.shortCode ?? 'this subject'}?`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleConfirmDeletePyq}
        onCancel={() => setPendingDeletePyq(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    gap: Spacing.md,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitleWrap: {
    flex: 1,
    gap: 2,
  },
  topCode: {
    fontSize: 16,
    fontWeight: '800',
  },
  topSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  sectionHeadingRow: {
    gap: 2,
  },
  sectionTitleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  optionalBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  optionalBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  syllabusModeRow: {
    gap: Spacing.xs,
  },
  syllabusOptionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Spacing.md,
    paddingVertical: 9,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  syllabusOptionText: {
    fontSize: 13,
    fontWeight: '700',
  },
  skipNotice: {
    fontSize: 12,
    lineHeight: 17,
    fontStyle: 'italic',
  },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
  card: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  pdfBox: {
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  pdfInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  pdfMeta: {
    flex: 1,
    gap: 2,
  },
  pdfFileName: {
    fontSize: 13,
    fontWeight: '700',
  },
  pdfSub: {
    fontSize: 12,
  },
  noPdfText: {
    fontSize: 12,
    lineHeight: 17,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '700',
  },
  extractionHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  pdfActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  pdfActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: Radius.md,
  },
  pdfActionPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  pdfActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
  },
  syllabusInput: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    minHeight: 150,
    fontSize: 14,
    lineHeight: 20,
  },
  pyqTopActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  emptyPyqCard: {
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    borderWidth: 1,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  pyqList: {
    gap: Spacing.md,
  },
});
