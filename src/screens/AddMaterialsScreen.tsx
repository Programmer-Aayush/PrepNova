import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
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
import { PrimaryButton } from '@/components/PrimaryButton';
import { PyqCard } from '@/components/PyqCard';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import {
  createEmptyPyq,
  createSamplePyqs,
  SAMPLE_SYLLABUS,
} from '@/services/sampleData';
import { synchronizeTopicsWithMaterials } from '@/services/topicAnalysisService';
import { validateMaterialsInput } from '@/services/validationService';
import {
  loadStudyMaterials,
  saveStudyMaterials,
} from '@/storage/materialsStorage';
import { loadSavedTopics, saveSavedTopics } from '@/storage/topicsStorage';
import {
  MaterialsValidationResult,
  PyqPaper,
  StudyMaterials,
} from '@/types/planner';

const EMPTY_VALIDATION: MaterialsValidationResult = {
  isValid: true,
  pyqErrors: {},
};

export function AddMaterialsScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const [syllabus, setSyllabus] = useState('');
  const [pyqs, setPyqs] = useState<PyqPaper[]>(() => [
    createEmptyPyq('init1'),
    createEmptyPyq('init2'),
  ]);
  const [validation, setValidation] =
    useState<MaterialsValidationResult>(EMPTY_VALIDATION);
  const [hasTriedSubmit, setHasTriedSubmit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [confirmSampleVisible, setConfirmSampleVisible] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadExisting() {
      try {
        const existing = await loadStudyMaterials();
        if (active && existing) {
          setSyllabus(existing.syllabus);
          setPyqs(
            existing.pyqs.length >= 2
              ? existing.pyqs
              : [...existing.pyqs, createEmptyPyq('fill')]
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadExisting();

    return () => {
      active = false;
    };
  }, []);

  const revalidateIfNeeded = (nextSyllabus: string, nextPyqs: PyqPaper[]) => {
    if (hasTriedSubmit) {
      setValidation(validateMaterialsInput(nextSyllabus, nextPyqs));
    }
  };

  const handleSyllabusChange = (text: string) => {
    setSyllabus(text);
    setStatusMessage(null);
    setSaveError(null);
    revalidateIfNeeded(text, pyqs);
  };

  const handleTitleChange = (id: string, title: string) => {
    const nextPyqs = pyqs.map((item) =>
      item.id === id ? { ...item, title } : item
    );
    setPyqs(nextPyqs);
    setStatusMessage(null);
    revalidateIfNeeded(syllabus, nextPyqs);
  };

  const handleContentChange = (id: string, content: string) => {
    const nextPyqs = pyqs.map((item) =>
      item.id === id ? { ...item, content } : item
    );
    setPyqs(nextPyqs);
    setStatusMessage(null);
    revalidateIfNeeded(syllabus, nextPyqs);
  };

  const handleRequestDeletePyq = (id: string) => {
    const target = pyqs.find((item) => item.id === id);
    if (!target) {
      return;
    }

    if (!target.title.trim() && !target.content.trim()) {
      const nextPyqs = pyqs.filter((item) => item.id !== id);
      setPyqs(nextPyqs);
      revalidateIfNeeded(syllabus, nextPyqs);
      return;
    }

    setPendingDeleteId(id);
  };

  const handleConfirmDeletePyq = () => {
    if (!pendingDeleteId) {
      return;
    }
    const nextPyqs = pyqs.filter((item) => item.id !== pendingDeleteId);
    setPyqs(nextPyqs);
    setPendingDeleteId(null);
    setStatusMessage('PYQ paper removed. Save changes to update your data.');
    revalidateIfNeeded(syllabus, nextPyqs);
  };

  const handleAddPyq = () => {
    const nextPyqs = [...pyqs, createEmptyPyq()];
    setPyqs(nextPyqs);
    setStatusMessage(null);
    revalidateIfNeeded(syllabus, nextPyqs);
  };

  const applySampleData = () => {
    const samplePyqs = createSamplePyqs();
    setSyllabus(SAMPLE_SYLLABUS);
    setPyqs(samplePyqs);
    setValidation(EMPTY_VALIDATION);
    setHasTriedSubmit(false);
    setSaveError(null);
    setStatusMessage('Sample syllabus and 3 PYQ papers loaded.');
  };

  const handleUseSampleData = () => {
    const hasExistingContent =
      syllabus.trim().length > 0 ||
      pyqs.some((p) => p.title.trim().length > 0 || p.content.trim().length > 0);

    if (hasExistingContent) {
      setConfirmSampleVisible(true);
      return;
    }

    applySampleData();
  };

  const handleSaveAndContinue = async () => {
    setHasTriedSubmit(true);
    setSaveError(null);
    const result = validateMaterialsInput(syllabus, pyqs);
    setValidation(result);

    if (!result.isValid) {
      return;
    }

    try {
      setSaving(true);
      const nextMaterials: StudyMaterials = {
        syllabus: syllabus.trim(),
        pyqs: pyqs.map((paper) => ({
          id: paper.id,
          title: paper.title.trim(),
          content: paper.content.trim(),
        })),
        updatedAt: new Date().toISOString(),
      };

      await saveStudyMaterials(nextMaterials);

      // Keep topic analysis synchronized while preserving manual edits.
      const existingTopics = await loadSavedTopics();
      const synchronized = await synchronizeTopicsWithMaterials(
        nextMaterials,
        existingTopics,
        { forceFresh: false }
      );
      await saveSavedTopics(synchronized);

      setStatusMessage(
        'Syllabus, PYQs, and topic analysis saved successfully.'
      );

      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)');
      }
    } catch {
      setSaveError(
        'Could not save your study materials locally. Your previous saved data was kept intact.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const pendingPaper = pyqs.find((p) => p.id === pendingDeleteId);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <View
        style={[
          styles.topBar,
          {
            borderBottomColor: colors.borderWarm,
            backgroundColor: colors.background,
          },
        ]}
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

        <Text style={[styles.topBarTitle, { color: colors.text }]}>
          Add Syllabus & PYQs
        </Text>

        <Pressable
          onPress={handleUseSampleData}
          accessibilityRole="button"
          accessibilityLabel="Use Sample Data"
          style={({ pressed }) => [
            styles.samplePill,
            { backgroundColor: colors.lightOrange },
            pressed && styles.samplePillPressed,
          ]}
        >
          <Ionicons name="flash-outline" size={14} color={colors.lightOrangeText} />
          <Text style={[styles.samplePillText, { color: colors.lightOrangeText }]}>
            Use Sample Data
          </Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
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
            showsVerticalScrollIndicator={false}
          >
            {saveError ? (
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
                  {saveError}
                </Text>
              </View>
            ) : null}

            {!validation.isValid && validation.summaryMessage ? (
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
                  {validation.summaryMessage}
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

            <View
              style={[
                styles.sectionCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Course Syllabus
                </Text>
                <View
                  style={[
                    styles.requiredBadge,
                    { backgroundColor: colors.lightOrangeSoft },
                  ]}
                >
                  <Text style={[styles.requiredText, { color: colors.orange }]}>
                    Required
                  </Text>
                </View>
              </View>
              <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                Paste your units, modules, or chapter topics here.
              </Text>
              <TextInput
                value={syllabus}
                onChangeText={handleSyllabusChange}
                placeholder="Paste your full syllabus (units, chapters, key topics)..."
                placeholderTextColor={colors.textSecondary}
                multiline
                textAlignVertical="top"
                style={[
                  styles.syllabusInput,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: validation.syllabusError
                      ? colors.danger
                      : colors.border,
                    color: colors.text,
                  },
                ]}
              />
              {validation.syllabusError ? (
                <Text style={[styles.fieldErrorText, { color: colors.danger }]}>
                  {validation.syllabusError}
                </Text>
              ) : null}
            </View>

            <View style={styles.pyqSectionHeader}>
              <View>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Previous Year Question Papers
                </Text>
                <Text
                  style={[styles.helperText, { color: colors.textSecondary }]}
                >
                  Add at least 2 past papers ({pyqs.length} added)
                </Text>
              </View>
            </View>

            {validation.pyqCountError ? (
              <View
                style={[
                  styles.countErrorBox,
                  { backgroundColor: colors.dangerSoft },
                ]}
              >
                <Text style={[styles.fieldErrorText, { color: colors.danger }]}>
                  {validation.pyqCountError}
                </Text>
              </View>
            ) : null}

            <View style={styles.pyqList}>
              {pyqs.map((paper, index) => (
                <PyqCard
                  key={paper.id}
                  index={index}
                  paper={paper}
                  error={validation.pyqErrors[paper.id]}
                  onChangeTitle={handleTitleChange}
                  onChangeContent={handleContentChange}
                  onDelete={handleRequestDeletePyq}
                />
              ))}
            </View>

            <PrimaryButton
              label="Add Another PYQ"
              icon="add-outline"
              variant="outline"
              onPress={handleAddPyq}
            />
          </ScrollView>

          <View
            style={[
              styles.footer,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.borderWarm,
              },
            ]}
          >
            <PrimaryButton
              label="Save & Continue"
              icon="checkmark-circle-outline"
              onPress={handleSaveAndContinue}
              loading={saving}
            />
          </View>
        </KeyboardAvoidingView>
      )}

      <ConfirmDialog
        visible={pendingDeleteId !== null}
        title="Delete PYQ Paper?"
        message={`Remove "${
          pendingPaper?.title.trim() || 'this PYQ paper'
        }"? You can still cancel or tap Save & Continue to apply changes.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleConfirmDeletePyq}
        onCancel={() => setPendingDeleteId(null)}
      />

      <ConfirmDialog
        visible={confirmSampleVisible}
        title="Load Sample Data?"
        message="This will replace your current editor fields with the sample syllabus and 3 PYQ papers."
        confirmLabel="Load Sample"
        onConfirm={() => {
          setConfirmSampleVisible(false);
          applySampleData();
        }}
        onCancel={() => setConfirmSampleVisible(false)}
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
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    gap: Spacing.sm,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  topBarTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
  },
  samplePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.pill,
  },
  samplePillPressed: {
    opacity: 0.8,
  },
  samplePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  sectionCard: {
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  requiredBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  requiredText: {
    fontSize: 11,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 13,
  },
  syllabusInput: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    minHeight: 160,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  fieldErrorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pyqSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countErrorBox: {
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  pyqList: {
    gap: Spacing.md,
  },
  footer: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
    borderTopWidth: 1,
  },
});
