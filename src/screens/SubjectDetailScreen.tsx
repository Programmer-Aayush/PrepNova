import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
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
import { formatFileSize } from '@/services/pdfPickerService';
import {
  deleteSubjectPyqDocument,
  getInitializedAcademicState,
  removeSubjectSyllabusPdf,
  runSubjectTopicAnalysis,
  saveSubjectSyllabusDocument,
  upsertSubjectPyqDocument,
} from '@/services/subjectService';
import {
  ExtractionStatus,
  PyqDocument,
  Subject,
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

      setSubject(foundSubject);
      setSyllabusDoc(foundSyl);
      setSyllabusText(foundSyl?.extractedText ?? '');
      setPyqDrafts(foundPyqs);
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
        extractionStatus: outcome.extractionStatus ?? 'extraction_completed',
        extractionMessage: outcome.extractionMessage,
        fileSize: outcome.fileSize ?? 0,
        pageCount: outcome.pageCount,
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
        extractionStatus: outcome.extractionStatus ?? 'extraction_completed',
        extractionMessage: outcome.extractionMessage,
        fileSize: outcome.fileSize ?? paper.fileSize,
        pageCount: outcome.pageCount ?? paper.pageCount,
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

  const handleAnalyzeSubjectTopics = async () => {
    if (!subject) {
      return;
    }
    setAnalyzing(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const { result } = await runSubjectTopicAnalysis(subject.id, false);
      setStatusMessage(
        `Analyzed ${result.topics.length} topic(s) for ${subject.shortCode}.`
      );
      router.push({
        pathname: '/(tabs)/topics',
        params: { subjectId: subject.id },
      });
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Add syllabus text and at least one PYQ with text first.'
      );
    } finally {
      setAnalyzing(false);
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

            {/* SECTION A: SYLLABUS */}
            <View style={styles.sectionHeadingRow}>
              <Text style={[styles.sectionEyebrow, { color: colors.orange }]}>
                SECTION A
              </Text>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Syllabus
              </Text>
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
                  {subject.shortCode} Syllabus
                </Text>
                <ExtractionStatusBadge status={displaySyllabusStatus} />
              </View>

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

            <PrimaryButton
              label={`Analyze ${subject.shortCode} Topics`}
              icon="analytics-outline"
              onPress={handleAnalyzeSubjectTopics}
              loading={analyzing}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      )}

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
