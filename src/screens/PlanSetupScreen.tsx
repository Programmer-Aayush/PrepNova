import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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

import { PrimaryButton } from '@/components/PrimaryButton';
import { PriorityBadge } from '@/components/PriorityBadge';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import {
  addDaysToDateString,
  diffDaysBetween,
  formatDisplayDate,
  generateRevisionPlan,
  getTodayDateString,
  parseDateString,
  validatePlanSetup,
} from '@/services/planGeneratorService';
import { getInitializedAcademicState } from '@/services/subjectService';
import { synchronizeTopicsWithMaterials } from '@/services/topicAnalysisService';
import { loadStudyMaterials } from '@/storage/materialsStorage';
import { loadRevisionPlan, saveRevisionPlan } from '@/storage/planStorage';
import { loadSavedTopics, saveSavedTopics } from '@/storage/topicsStorage';
import {
  ConfidenceLevel,
  DailyStudyHours,
  PlanSetupInput,
  PlanSetupValidationResult,
  Subject,
  TopicAnalysisItem,
} from '@/types/planner';

const DAILY_HOUR_OPTIONS: { value: DailyStudyHours; label: string }[] = [
  { value: 1, label: '1 hour' },
  { value: 2, label: '2 hours' },
  { value: 3, label: '3 hours' },
  { value: 4, label: '4+ hours' },
];

const CONFIDENCE_OPTIONS: ConfidenceLevel[] = ['Low', 'Medium', 'High'];
const EXAM_PRESETS = [7, 14, 21, 30];

export function PlanSetupScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const todayStr = getTodayDateString();

  const [readySubjects, setReadySubjects] = useState<Subject[]>([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [subjectTopicsMap, setSubjectTopicsMap] = useState<
    Record<string, TopicAnalysisItem[]>
  >({});
  const [legacyFallbackTopics, setLegacyFallbackTopics] = useState<
    TopicAnalysisItem[]
  >([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [examDate, setExamDate] = useState(() =>
    addDaysToDateString(todayStr, 14)
  );
  const [dailyHours, setDailyHours] = useState<DailyStudyHours>(2);
  const [topicConfidence, setTopicConfidence] = useState<
    Record<string, ConfidenceLevel>
  >({});
  const [unavailableDates, setUnavailableDates] = useState<string[]>([]);
  const [customUnavailableInput, setCustomUnavailableInput] = useState('');
  const [customDateError, setCustomDateError] = useState<string | null>(null);
  const [showConfidence, setShowConfidence] = useState(false);
  const [validation, setValidation] = useState<PlanSetupValidationResult>({
    isValid: true,
  });

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const [academicState, materials, existingTopics, existingPlan] =
          await Promise.all([
            getInitializedAcademicState(),
            loadStudyMaterials(),
            loadSavedTopics(),
            loadRevisionPlan(),
          ]);

        if (!active) {
          return;
        }

        const activeProfile =
          academicState.profiles.find(
            (p) => p.id === academicState.activeProfileId
          ) ?? academicState.profiles[0];

        const activeSubjects = activeProfile
          ? academicState.subjects.filter(
              (s) => s.profileId === activeProfile.id && s.status === 'active'
            )
          : [];

        const topicsBySubject: Record<string, TopicAnalysisItem[]> = {};
        const subjectsWithTopics: Subject[] = [];

        for (const subj of activeSubjects) {
          const res = academicState.subjectTopics[subj.id];
          if (res && res.topics.length > 0) {
            topicsBySubject[subj.id] = res.topics.slice(0, 10);
            subjectsWithTopics.push(subj);
          }
        }

        let fallback: TopicAnalysisItem[] = [];
        if (
          subjectsWithTopics.length === 0 &&
          materials &&
          materials.syllabus.trim() &&
          materials.pyqs.length > 0
        ) {
          const synced = await synchronizeTopicsWithMaterials(
            materials,
            existingTopics,
            { forceFresh: false }
          );
          if (
            !existingTopics ||
            synced.materialsUpdatedAt !== existingTopics.materialsUpdatedAt
          ) {
            await saveSavedTopics(synced);
          }
          fallback = synced.topics.slice(0, 10);
        }

        if (!active) {
          return;
        }

        setReadySubjects(subjectsWithTopics);
        setSubjectTopicsMap(topicsBySubject);
        setLegacyFallbackTopics(fallback);

        if (existingPlan) {
          setExamDate(existingPlan.setup.examDate);
          setDailyHours(existingPlan.setup.dailyHours);
          setTopicConfidence(existingPlan.setup.topicConfidence);
          setUnavailableDates(existingPlan.setup.unavailableDates);

          const savedSelection = existingPlan.setup.selectedSubjectIds;
          if (savedSelection && savedSelection.length > 0) {
            const validIds = savedSelection.filter((id) =>
              subjectsWithTopics.some((s) => s.id === id)
            );
            setSelectedSubjectIds(
              validIds.length > 0
                ? validIds
                : subjectsWithTopics.map((s) => s.id)
            );
          } else {
            setSelectedSubjectIds(subjectsWithTopics.map((s) => s.id));
          }
        } else {
          setSelectedSubjectIds(subjectsWithTopics.map((s) => s.id));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    bootstrap();

    return () => {
      active = false;
    };
  }, []);

  const selectedTopicsPool = useMemo(() => {
    if (readySubjects.length > 0) {
      const pool: TopicAnalysisItem[] = [];
      for (const sid of selectedSubjectIds) {
        const list = subjectTopicsMap[sid];
        if (list) {
          pool.push(...list);
        }
      }
      return pool;
    }
    return legacyFallbackTopics;
  }, [
    readySubjects,
    selectedSubjectIds,
    subjectTopicsMap,
    legacyFallbackTopics,
  ]);

  const hasAnyTopicsAvailable =
    readySubjects.length > 0 || legacyFallbackTopics.length > 0;

  const selectableDateChips = useMemo(() => {
    const span = diffDaysBetween(todayStr, examDate);
    if (span <= 0) {
      return [];
    }
    const maxChips = Math.min(span, 21);
    const list: string[] = [];
    for (let i = 0; i < maxChips; i += 1) {
      list.push(addDaysToDateString(todayStr, i));
    }
    return list;
  }, [todayStr, examDate]);

  const availableStudyDaysCount = useMemo(() => {
    const span = diffDaysBetween(todayStr, examDate);
    if (span <= 0) {
      return 0;
    }
    const unavailableSet = new Set(unavailableDates);
    let count = 0;
    for (let i = 0; i < span; i += 1) {
      const dateStr = addDaysToDateString(todayStr, i);
      if (!unavailableSet.has(dateStr)) {
        count += 1;
      }
    }
    return count;
  }, [todayStr, examDate, unavailableDates]);

  const handleToggleSubject = (subjectId: string) => {
    setSelectedSubjectIds((prev) =>
      prev.includes(subjectId)
        ? prev.filter((id) => id !== subjectId)
        : [...prev, subjectId]
    );
    setValidation({ isValid: true });
  };

  const handleStepExamDate = (delta: number) => {
    const parsed = parseDateString(examDate);
    const base = parsed ? examDate : todayStr;
    setExamDate(addDaysToDateString(base, delta));
    setValidation({ isValid: true });
  };

  const handlePresetExamDate = (daysAhead: number) => {
    setExamDate(addDaysToDateString(todayStr, daysAhead));
    setValidation({ isValid: true });
  };

  const handleToggleUnavailableDate = (dateStr: string) => {
    setUnavailableDates((prev) =>
      prev.includes(dateStr)
        ? prev.filter((d) => d !== dateStr)
        : [...prev, dateStr].sort()
    );
    setValidation({ isValid: true });
  };

  const handleAddCustomUnavailableDate = () => {
    const trimmed = customUnavailableInput.trim();
    if (!trimmed) {
      return;
    }

    if (!parseDateString(trimmed)) {
      setCustomDateError('Use YYYY-MM-DD format (e.g., 2026-12-18).');
      return;
    }

    if (
      diffDaysBetween(todayStr, trimmed) < 0 ||
      diffDaysBetween(trimmed, examDate) <= 0
    ) {
      setCustomDateError(
        'Choose a date between today and the day before your exam.'
      );
      return;
    }

    setCustomDateError(null);
    if (!unavailableDates.includes(trimmed)) {
      setUnavailableDates((prev) => [...prev, trimmed].sort());
    }
    setCustomUnavailableInput('');
    setValidation({ isValid: true });
  };

  const handleConfidenceChange = (topicId: string, level: ConfidenceLevel) => {
    setTopicConfidence((prev) => ({
      ...prev,
      [topicId]: level,
    }));
  };

  const handleGeneratePlan = async () => {
    if (readySubjects.length > 0 && selectedSubjectIds.length === 0) {
      setValidation({
        isValid: false,
        subjectError: 'Select at least one subject to include in your plan.',
        summaryMessage: 'Please select at least one subject.',
      });
      return;
    }

    const setup: PlanSetupInput = {
      examDate: examDate.trim(),
      dailyHours,
      topicConfidence,
      unavailableDates,
      selectedSubjectIds:
        readySubjects.length > 0 ? selectedSubjectIds : undefined,
    };

    const result = validatePlanSetup(setup, todayStr);
    setValidation(result);

    if (!result.isValid) {
      return;
    }

    try {
      setSaving(true);
      const plan = generateRevisionPlan(selectedTopicsPool, setup, todayStr);
      await saveRevisionPlan(plan);
      router.replace('/(tabs)/plan');
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not generate your revision plan. Please try again.';
      Alert.alert('Plan Generation Error', message);
    } finally {
      setSaving(false);
    }
  };

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/plan');
    }
  };

  const daysUntilExam = diffDaysBetween(todayStr, examDate);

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
        <Text style={[styles.topBarTitle, { color: colors.text }]}>
          Plan Setup
        </Text>
        <View style={styles.topBarSpacer} />
      </View>

      {loading ? (
        <View style={styles.centeredBox}>
          <ActivityIndicator size="large" color={colors.orange} />
        </View>
      ) : !hasAnyTopicsAvailable ? (
        <View style={styles.emptyWrap}>
          <View
            style={[
              styles.card,
              CardShadow,
              styles.emptyCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.borderWarm,
              },
            ]}
          >
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: colors.lightOrangeSoft },
              ]}
            >
              <Ionicons
                name="library-outline"
                size={30}
                color={colors.orange}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              Analyze Subject Topics First
            </Text>
            <Text
              style={[styles.emptyBody, { color: colors.textSecondary }]}
            >
              Open My Subjects, upload your syllabus and PYQs for at least one
              subject, and run Topic Finder before building your revision plan.
            </Text>
            <PrimaryButton
              label="Open My Subjects"
              icon="library-outline"
              onPress={() => router.replace('/subjects')}
              style={styles.fullWidth}
            />
          </View>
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
            {!validation.isValid && validation.summaryMessage ? (
              <View
                style={[
                  styles.errorBanner,
                  {
                    backgroundColor: colors.dangerSoft,
                    borderColor: colors.danger,
                  },
                ]}
              >
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
                <Text
                  style={[styles.errorBannerText, { color: colors.danger }]}
                >
                  {validation.summaryMessage}
                </Text>
              </View>
            ) : null}

            {/* Subject Selection */}
            {readySubjects.length > 0 ? (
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
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Select Subjects
                </Text>
                <Text
                  style={[styles.helperText, { color: colors.textSecondary }]}
                >
                  Choose which ready subjects to include. Your daily schedule
                  balances across selected subjects.
                </Text>

                <View style={styles.subjectChipsWrap}>
                  {readySubjects.map((subj) => {
                    const selected = selectedSubjectIds.includes(subj.id);
                    const count = subjectTopicsMap[subj.id]?.length ?? 0;
                    return (
                      <Pressable
                        key={subj.id}
                        onPress={() => handleToggleSubject(subj.id)}
                        style={[
                          styles.subjectSelectChip,
                          {
                            backgroundColor: selected
                              ? colors.orange
                              : colors.inputBg,
                            borderColor: selected
                              ? colors.orange
                              : colors.borderWarm,
                          },
                        ]}
                      >
                        <Ionicons
                          name={selected ? 'checkbox' : 'square-outline'}
                          size={16}
                          color={selected ? '#FFFFFF' : colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.subjectSelectText,
                            { color: selected ? '#FFFFFF' : colors.text },
                          ]}
                        >
                          {subj.shortCode} ({count})
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {validation.subjectError ? (
                  <Text style={[styles.fieldError, { color: colors.danger }]}>
                    {validation.subjectError}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {/* Exam Date */}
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
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Exam Date
              </Text>
              <Text
                style={[styles.helperText, { color: colors.textSecondary }]}
              >
                Enter YYYY-MM-DD or pick a quick preset.
              </Text>

              <View style={styles.dateInputRow}>
                <Pressable
                  onPress={() => handleStepExamDate(-1)}
                  accessibilityRole="button"
                  accessibilityLabel="Previous day"
                  style={[
                    styles.stepperButton,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons name="remove" size={18} color={colors.text} />
                </Pressable>

                <TextInput
                  value={examDate}
                  onChangeText={(text) => {
                    setExamDate(text);
                    setValidation({ isValid: true });
                  }}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textSecondary}
                  style={[
                    styles.dateInput,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: validation.examDateError
                        ? colors.danger
                        : colors.border,
                      color: colors.text,
                    },
                  ]}
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                <Pressable
                  onPress={() => handleStepExamDate(1)}
                  accessibilityRole="button"
                  accessibilityLabel="Next day"
                  style={[
                    styles.stepperButton,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons name="add" size={18} color={colors.text} />
                </Pressable>
              </View>

              {validation.examDateError ? (
                <Text style={[styles.fieldError, { color: colors.danger }]}>
                  {validation.examDateError}
                </Text>
              ) : daysUntilExam > 0 ? (
                <Text
                  style={[styles.datePreviewText, { color: colors.orange }]}
                >
                  {formatDisplayDate(examDate)} • {daysUntilExam} day
                  {daysUntilExam === 1 ? '' : 's'} away ({availableStudyDaysCount}{' '}
                  study day{availableStudyDaysCount === 1 ? '' : 's'})
                </Text>
              ) : null}

              <View style={styles.presetsRow}>
                {EXAM_PRESETS.map((days) => {
                  const target = addDaysToDateString(todayStr, days);
                  const active = examDate === target;
                  return (
                    <Pressable
                      key={days}
                      onPress={() => handlePresetExamDate(days)}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: active
                            ? colors.lightOrange
                            : colors.inputBg,
                          borderColor: active
                            ? colors.orange
                            : colors.borderWarm,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          {
                            color: active
                              ? colors.lightOrangeText
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        In {days}d
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Daily Study Time */}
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
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Daily Study Time
              </Text>
              <Text
                style={[styles.helperText, { color: colors.textSecondary }]}
              >
                How much time can you realistically commit each day?
              </Text>

              <View style={styles.hoursGrid}>
                {DAILY_HOUR_OPTIONS.map((option) => {
                  const active = dailyHours === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => setDailyHours(option.value)}
                      style={[
                        styles.hourOption,
                        {
                          backgroundColor: active
                            ? colors.orange
                            : colors.inputBg,
                          borderColor: active
                            ? colors.orange
                            : colors.borderWarm,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.hourOptionText,
                          { color: active ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Optional Unavailable Dates */}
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
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Unavailable Dates
                </Text>
                <View
                  style={[
                    styles.optionalBadge,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.optionalText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Optional
                  </Text>
                </View>
              </View>
              <Text
                style={[styles.helperText, { color: colors.textSecondary }]}
              >
                Tap any days you cannot study. We will skip scheduling tasks on
                those dates.
              </Text>

              {selectableDateChips.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.dateChipsRow}
                >
                  {selectableDateChips.map((dateStr) => {
                    const isUnavailable = unavailableDates.includes(dateStr);
                    return (
                      <Pressable
                        key={dateStr}
                        onPress={() => handleToggleUnavailableDate(dateStr)}
                        style={[
                          styles.dateChip,
                          {
                            backgroundColor: isUnavailable
                              ? colors.dangerSoft
                              : colors.inputBg,
                            borderColor: isUnavailable
                              ? colors.danger
                              : colors.borderWarm,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dateChipText,
                            {
                              color: isUnavailable ? colors.danger : colors.text,
                              textDecorationLine: isUnavailable
                                ? 'line-through'
                                : 'none',
                            },
                          ]}
                        >
                          {formatDisplayDate(dateStr)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <View style={styles.customDateRow}>
                <TextInput
                  value={customUnavailableInput}
                  onChangeText={(text) => {
                    setCustomUnavailableInput(text);
                    setCustomDateError(null);
                  }}
                  placeholder="Add date (YYYY-MM-DD)"
                  placeholderTextColor={colors.textSecondary}
                  style={[
                    styles.customDateInput,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                  autoCapitalize="none"
                />
                <Pressable
                  onPress={handleAddCustomUnavailableDate}
                  style={[
                    styles.addDateButton,
                    { backgroundColor: colors.lightOrange },
                  ]}
                >
                  <Text
                    style={[
                      styles.addDateButtonText,
                      { color: colors.lightOrangeText },
                    ]}
                  >
                    Add
                  </Text>
                </Pressable>
              </View>

              {customDateError ? (
                <Text style={[styles.fieldError, { color: colors.danger }]}>
                  {customDateError}
                </Text>
              ) : null}

              {unavailableDates.length > 0 ? (
                <View style={styles.selectedUnavailableWrap}>
                  {unavailableDates.map((dateStr) => (
                    <Pressable
                      key={`selected_${dateStr}`}
                      onPress={() => handleToggleUnavailableDate(dateStr)}
                      style={[
                        styles.selectedUnavailableChip,
                        { backgroundColor: colors.lightOrangeSoft },
                      ]}
                    >
                      <Text
                        style={[
                          styles.selectedUnavailableText,
                          { color: colors.text },
                        ]}
                      >
                        {dateStr}
                      </Text>
                      <Ionicons name="close" size={14} color={colors.text} />
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {validation.availabilityError ? (
                <Text style={[styles.fieldError, { color: colors.danger }]}>
                  {validation.availabilityError}
                </Text>
              ) : null}
            </View>

            {/* Optional Topic Confidence */}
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
              <Pressable
                onPress={() => setShowConfidence((prev) => !prev)}
                style={styles.confidenceHeader}
              >
                <View style={styles.confidenceHeaderText}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.sectionTitle, { color: colors.text }]}>
                      Topic Confidence
                    </Text>
                    <View
                      style={[
                        styles.optionalBadge,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor: colors.borderWarm,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.optionalText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Optional
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[styles.helperText, { color: colors.textSecondary }]}
                  >
                    Mark weak topics as Low confidence to prioritize them early.
                  </Text>
                </View>
                <Ionicons
                  name={showConfidence ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={colors.text}
                />
              </Pressable>

              {showConfidence ? (
                <View
                  style={[
                    styles.confidenceList,
                    { borderTopColor: colors.borderWarm },
                  ]}
                >
                  {selectedTopicsPool.map((topic) => {
                    const currentLevel =
                      topicConfidence[topic.id] ?? 'Medium';
                    return (
                      <View key={topic.id} style={styles.confidenceItem}>
                        <View style={styles.confidenceTopicRow}>
                          <Text
                            style={[
                              styles.confidenceTopicName,
                              { color: colors.text },
                            ]}
                            numberOfLines={2}
                          >
                            {topic.subjectShortCode
                              ? `[${topic.subjectShortCode}] ${topic.topicName}`
                              : topic.topicName}
                          </Text>
                          <PriorityBadge priority={topic.priority} />
                        </View>
                        <View style={styles.confidenceSegmentRow}>
                          {CONFIDENCE_OPTIONS.map((level) => {
                            const active = currentLevel === level;
                            return (
                              <Pressable
                                key={level}
                                onPress={() =>
                                  handleConfidenceChange(topic.id, level)
                                }
                                style={[
                                  styles.confidencePill,
                                  {
                                    backgroundColor: active
                                      ? colors.orange
                                      : colors.inputBg,
                                    borderColor: active
                                      ? colors.orange
                                      : colors.borderWarm,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.confidencePillText,
                                    {
                                      color: active
                                        ? '#FFFFFF'
                                        : colors.textSecondary,
                                    },
                                  ]}
                                >
                                  {level}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </View>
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
              label="Generate Revision Plan"
              icon="calendar-outline"
              onPress={handleGeneratePlan}
              loading={saving}
            />
          </View>
        </KeyboardAvoidingView>
      )}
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
    fontSize: 17,
    fontWeight: '700',
  },
  topBarSpacer: {
    width: 36,
  },
  centeredBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    flex: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
  },
  emptyCard: {
    alignItems: 'center',
    padding: Spacing.xl,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  fullWidth: {
    alignSelf: 'stretch',
    marginTop: Spacing.sm,
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  subjectChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  subjectSelectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  subjectSelectText: {
    fontSize: 13,
    fontWeight: '700',
  },
  optionalBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.pill,
  },
  optionalText: {
    fontSize: 11,
    fontWeight: '600',
  },
  helperText: {
    fontSize: 13,
    lineHeight: 19,
  },
  dateInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  stepperButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    height: 44,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  fieldError: {
    fontSize: 12,
    fontWeight: '600',
  },
  datePreviewText: {
    fontSize: 13,
    fontWeight: '600',
  },
  presetsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
    alignItems: 'center',
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  hoursGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  hourOption: {
    width: '48%',
    paddingVertical: 12,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  hourOptionText: {
    fontSize: 14,
    fontWeight: '700',
  },
  dateChipsRow: {
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  dateChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  dateChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  customDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  customDateInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    height: 42,
    fontSize: 13,
  },
  addDateButton: {
    paddingHorizontal: Spacing.lg,
    height: 42,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addDateButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  selectedUnavailableWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  selectedUnavailableChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  selectedUnavailableText: {
    fontSize: 12,
    fontWeight: '600',
  },
  confidenceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  confidenceHeaderText: {
    flex: 1,
    gap: 4,
  },
  confidenceList: {
    gap: Spacing.md,
    marginTop: Spacing.sm,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
  },
  confidenceItem: {
    gap: Spacing.sm,
  },
  confidenceTopicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  confidenceTopicName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  confidenceSegmentRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  confidencePill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: 'center',
  },
  confidencePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  footer: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
    borderTopWidth: 1,
  },
});
