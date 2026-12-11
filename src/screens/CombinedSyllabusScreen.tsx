import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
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

import { AiConsentModal } from '@/components/AiConsentModal';
import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { createUniqueId } from '@/services/academicPresetService';
import { pickAndProcessPdfDocument } from '@/services/documentManagerService';
import {
  mapCombinedSyllabusWithGemini,
  splitCombinedSyllabusLocally,
} from '@/services/geminiBackendService';
import {
  applyCombinedSyllabusMappingsToSubjects,
  getInitializedAcademicState,
  saveCombinedSyllabusMappingRecord,
} from '@/services/subjectService';
import {
  loadUserPreferences,
  updateAiPreferences,
} from '@/storage/preferencesStorage';
import {
  AcademicStoreState,
  CombinedSyllabusDocument,
  CombinedSyllabusMappingItem,
} from '@/types/planner';

export function CombinedSyllabusScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const [state, setState] = useState<AcademicStoreState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [combinedDocId, setCombinedDocId] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [localFileUri, setLocalFileUri] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [documentHash, setDocumentHash] = useState<string | undefined>();
  const [manualText, setManualText] = useState('');
  const [mappings, setMappings] = useState<CombinedSyllabusMappingItem[]>([]);
  const [unassignedSections, setUnassignedSections] = useState<string[]>([]);
  const [consentVisible, setConsentVisible] = useState(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const initialized = await getInitializedAcademicState();
      setState(initialized);
      const profileId =
        initialized.activeProfileId ?? initialized.profiles[0]?.id ?? '';
      const existingCombined: CombinedSyllabusDocument | undefined =
        initialized.combinedSyllabi.find((c) => c.profileId === profileId);

      if (existingCombined) {
        setCombinedDocId(existingCombined.id);
        setFileName(existingCombined.originalFileName);
        setLocalFileUri(existingCombined.localFileUri);
        setFileSize(existingCombined.fileSize);
        setDocumentHash(existingCombined.documentHash);
        setManualText(existingCombined.extractedFullText);
        setMappings(existingCombined.mappings);
        setUnassignedSections(existingCombined.unassignedSections);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadWorkspace();
    }, [loadWorkspace])
  );

  const activeProfile =
    state?.profiles.find((p) => p.id === state.activeProfileId) ??
    state?.profiles[0] ??
    null;

  const profileSubjects = useMemo(() => {
    if (!state || !activeProfile) return [];
    return state.subjects.filter(
      (s) => s.profileId === activeProfile.id && s.status === 'active'
    );
  }, [state, activeProfile]);

  const handleUploadCombinedPdf = async () => {
    if (!activeProfile) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const targetId = combinedDocId ?? createUniqueId('combsyl');
      const outcome = await pickAndProcessPdfDocument({
        subjectId: 'combined',
        docId: targetId,
        previousFileUri: localFileUri || undefined,
      });

      if (outcome.canceled) return;
      if (outcome.error || !outcome.localFileUri) {
        setErrorMessage(outcome.error ?? 'Could not open combined PDF.');
        return;
      }

      const nextText = outcome.extractedText || manualText;
      const { state: savedState, record } =
        await saveCombinedSyllabusMappingRecord({
          id: targetId,
          profileId: activeProfile.id,
          originalFileName: outcome.fileName ?? 'combined-syllabus.pdf',
          localFileUri: outcome.localFileUri,
          documentHash: outcome.documentHash,
          extractedFullText: nextText,
          extractionStatus: outcome.extractionStatus ?? 'pdf_selected',
          fileSize: outcome.fileSize ?? 0,
          pageCount: outcome.pageCount,
          mappings,
          unassignedSections,
        });

      setState(savedState);
      setCombinedDocId(record.id);
      setFileName(record.originalFileName);
      setLocalFileUri(record.localFileUri);
      setFileSize(record.fileSize);
      setDocumentHash(record.documentHash);
      setManualText(record.extractedFullText);
      setStatusMessage(
        'Combined semester PDF saved locally. Tap "Identify Subject Sections with AI" to split it across subjects.'
      );
    } finally {
      setBusy(false);
    }
  };

  const executeGeminiMapping = async () => {
    if (!activeProfile || profileSubjects.length === 0) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const { mapping } = await mapCombinedSyllabusWithGemini({
        subjects: profileSubjects,
        pdfUri: localFileUri || undefined,
        pdfName: fileName || 'combined-syllabus.pdf',
        manualText,
      });

      const targetId = combinedDocId ?? createUniqueId('combsyl');
      const { state: nextState, record } =
        await saveCombinedSyllabusMappingRecord({
          id: targetId,
          profileId: activeProfile.id,
          originalFileName: fileName,
          localFileUri,
          documentHash,
          extractedFullText: mapping.extractedFullText || manualText,
          extractionStatus: 'extraction_completed',
          fileSize,
          mappings: mapping.mappings,
          unassignedSections: mapping.unassignedSections,
        });

      setState(nextState);
      setCombinedDocId(record.id);
      setManualText(record.extractedFullText);
      setMappings(record.mappings);
      setUnassignedSections(record.unassignedSections);
      setStatusMessage(
        `AI mapped ${mapping.mappings.length} subject section(s). Review below and tap "Apply Mappings to Subjects".`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not map combined syllabus with AI.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRequestGeminiMapping = async () => {
    if (!localFileUri && !manualText.trim()) {
      setErrorMessage(
        'Upload a combined semester syllabus PDF or paste syllabus text first.'
      );
      return;
    }

    const prefs = await loadUserPreferences();
    if (prefs.aiConsentAccepted) {
      await executeGeminiMapping();
    } else {
      setConsentVisible(true);
    }
  };

  const handleLocalSplitFallback = async () => {
    if (!activeProfile || !manualText.trim()) {
      setErrorMessage(
        'Paste syllabus text below to split subjects locally offline (PDF image scanning requires AI backend).'
      );
      return;
    }

    setBusy(true);
    setErrorMessage(null);
    try {
      const localResult = splitCombinedSyllabusLocally(
        manualText,
        profileSubjects
      );
      const targetId = combinedDocId ?? createUniqueId('combsyl');
      const { state: nextState, record } =
        await saveCombinedSyllabusMappingRecord({
          id: targetId,
          profileId: activeProfile.id,
          originalFileName: fileName,
          localFileUri,
          documentHash,
          extractedFullText: manualText,
          extractionStatus: 'extraction_completed',
          fileSize,
          mappings: localResult.mappings,
          unassignedSections: localResult.unassignedSections,
        });
      setState(nextState);
      setCombinedDocId(record.id);
      setMappings(record.mappings);
      setUnassignedSections(record.unassignedSections);
      setStatusMessage(
        `Matched ${localResult.mappings.length} subject section(s) locally. Review before applying.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleApplyMappings = async () => {
    if (!combinedDocId || mappings.length === 0) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      const next = await applyCombinedSyllabusMappingsToSubjects(
        combinedDocId,
        mappings
      );
      setState(next);
      setStatusMessage(
        `Applied mapped syllabus sections to ${mappings.filter((m) => m.extractedSyllabusText.trim()).length} subject(s) without duplicating the PDF.`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <View style={[styles.topBar, { borderBottomColor: colors.borderWarm }]}>
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace('/subjects')
          }
          style={[
            styles.backButton,
            { backgroundColor: colors.card, borderColor: colors.borderWarm },
          ]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={[styles.topTitle, { color: colors.text }]}>
            Combined Semester Syllabus
          </Text>
          <Text style={[styles.topSub, { color: colors.textSecondary }]}>
            {activeProfile
              ? `${activeProfile.courseName} • ${activeProfile.semester}`
              : 'Profile-level syllabus mapping'}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.orange} />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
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

            <View
              style={[
                styles.card,
                CardShadow,
                { backgroundColor: colors.card, borderColor: colors.borderWarm },
              ]}
            >
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                1. Upload Shared Semester PDF (Optional)
              </Text>
              <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                Store one university syllabus PDF at the semester level without
                duplicating the file for every subject.
              </Text>

              {localFileUri ? (
                <View
                  style={[
                    styles.fileRow,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons
                    name="document-text"
                    size={20}
                    color={colors.orange}
                  />
                  <Text
                    style={[styles.fileName, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {fileName}
                  </Text>
                </View>
              ) : null}

              <PrimaryButton
                label={
                  localFileUri
                    ? 'Replace Combined Syllabus PDF'
                    : 'Upload Combined Semester Syllabus'
                }
                icon="cloud-upload-outline"
                onPress={handleUploadCombinedPdf}
                loading={busy}
              />

              <Text style={[styles.inputLabel, { color: colors.text }]}>
                Or paste / edit combined syllabus text
              </Text>
              <TextInput
                value={manualText}
                onChangeText={setManualText}
                multiline
                textAlignVertical="top"
                placeholder="Paste multi-subject syllabus text here if you prefer manual/local matching..."
                placeholderTextColor={colors.textSecondary}
                style={[
                  styles.textArea,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.borderWarm,
                    color: colors.text,
                  },
                ]}
              />

              <PrimaryButton
                label="Identify Subject Sections with AI"
                icon="sparkles-outline"
                onPress={handleRequestGeminiMapping}
                loading={busy}
              />
              <PrimaryButton
                label="Match Headings Locally (Offline)"
                variant="secondary"
                icon="git-branch-outline"
                onPress={handleLocalSplitFallback}
                loading={busy}
              />
            </View>

            {mappings.length > 0 ? (
              <View
                style={[
                  styles.card,
                  CardShadow,
                  { backgroundColor: colors.card, borderColor: colors.borderWarm },
                ]}
              >
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  2. Review & Correct Mapped Subjects
                </Text>
                <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                  Edit any subject&apos;s mapped syllabus before applying it to
                  your subjects.
                </Text>

                {mappings.map((item, idx) => (
                  <View
                    key={item.subjectId}
                    style={[
                      styles.mappingCard,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.borderWarm,
                      },
                    ]}
                  >
                    <View style={styles.mappingHeader}>
                      <Text style={[styles.mappingCode, { color: colors.orange }]}>
                        {item.shortCode} – {item.subjectName}
                      </Text>
                      <Text
                        style={[
                          styles.confBadge,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {item.confidence} confidence
                      </Text>
                    </View>
                    <TextInput
                      value={item.extractedSyllabusText}
                      onChangeText={(nextVal) =>
                        setMappings((prev) =>
                          prev.map((m, mIdx) =>
                            mIdx === idx
                              ? { ...m, extractedSyllabusText: nextVal }
                              : m
                          )
                        )
                      }
                      multiline
                      textAlignVertical="top"
                      style={[
                        styles.mappingInput,
                        {
                          backgroundColor: colors.card,
                          borderColor: colors.borderWarm,
                          color: colors.text,
                        },
                      ]}
                    />
                  </View>
                ))}

                {unassignedSections.length > 0 ? (
                  <View
                    style={[
                      styles.unassignedBox,
                      {
                        backgroundColor: colors.lightOrangeSoft,
                        borderColor: colors.orange,
                      },
                    ]}
                  >
                    <Text style={[styles.cardTitle, { color: colors.text }]}>
                      Unassigned Sections ({unassignedSections.length})
                    </Text>
                    {unassignedSections.slice(0, 6).map((sec, i) => (
                      <Text
                        key={i}
                        style={[styles.cardSub, { color: colors.textSecondary }]}
                      >
                        • {sec}
                      </Text>
                    ))}
                  </View>
                ) : null}

                <PrimaryButton
                  label="Apply Mappings to Subjects"
                  icon="checkmark-done-outline"
                  onPress={handleApplyMappings}
                  loading={busy}
                />
              </View>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <AiConsentModal
        visible={consentVisible}
        subjectLabel={activeProfile?.semester ?? 'Combined Syllabus'}
        paperCount={1}
        hasSyllabusContext
        onAcceptGemini={async () => {
          setConsentVisible(false);
          await updateAiPreferences({
            aiConsentAccepted: true,
            aiConsentAcceptedAt: new Date().toISOString(),
          });
          await executeGeminiMapping();
        }}
        onUseLocalFallback={async () => {
          setConsentVisible(false);
          await handleLocalSplitFallback();
        }}
        onCancel={() => setConsentVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1 },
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
  titleWrap: { flex: 1, gap: 2 },
  topTitle: { fontSize: 17, fontWeight: '800' },
  topSub: { fontSize: 12, fontWeight: '500' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
  bannerText: { flex: 1, fontSize: 13, fontWeight: '600' },
  card: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  cardSub: { fontSize: 12, lineHeight: 18 },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  fileName: { flex: 1, fontSize: 13, fontWeight: '700' },
  inputLabel: { fontSize: 13, fontWeight: '700' },
  textArea: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    minHeight: 130,
    fontSize: 13,
    lineHeight: 19,
  },
  mappingCard: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  mappingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  mappingCode: { fontSize: 14, fontWeight: '800' },
  confBadge: { fontSize: 11, fontWeight: '600' },
  mappingInput: {
    borderWidth: 1,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    minHeight: 90,
    fontSize: 13,
    lineHeight: 18,
  },
  unassignedBox: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 6,
  },
});
