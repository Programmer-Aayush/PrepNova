import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EditPlanTaskModal } from '@/components/EditPlanTaskModal';
import { PlanDayCard } from '@/components/PlanDayCard';
import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import {
  classifyPlanDays,
  diffDaysBetween,
  formatDisplayDate,
  getTodayDateString,
  regenerateRemainingPlan,
  updateScheduledTask,
} from '@/services/planGeneratorService';
import { getInitializedAcademicState } from '@/services/subjectService';
import { synchronizeTopicsWithMaterials } from '@/services/topicAnalysisService';
import { loadStudyMaterials } from '@/storage/materialsStorage';
import { loadRevisionPlan, saveRevisionPlan } from '@/storage/planStorage';
import { loadSavedTopics, saveSavedTopics } from '@/storage/topicsStorage';
import {
  RevisionPlan,
  RevisionPlanDay,
  RevisionTaskType,
  TopicAnalysisItem,
} from '@/types/planner';

type PlanFilter = 'All' | 'Pending' | 'Missed' | 'Completed';

const PLAN_FILTERS: PlanFilter[] = ['All', 'Pending', 'Missed', 'Completed'];

export function PlanScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const [plan, setPlan] = useState<RevisionPlan | null>(null);
  const [topics, setTopics] = useState<TopicAnalysisItem[]>([]);
  const [hasMaterials, setHasMaterials] = useState(false);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<PlanFilter>('All');
  const [editingDay, setEditingDay] = useState<RevisionPlanDay | null>(null);

  const todayStr = getTodayDateString();

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function fetchPlan() {
        setLoading(true);
        setStatusMessage(null);
        try {
          const [academicState, materials, existingTopics, storedPlan] =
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
                (s) =>
                  s.profileId === activeProfile.id && s.status === 'active'
              )
            : [];

          const subjectTopicPool: TopicAnalysisItem[] = [];
          for (const subj of activeSubjects) {
            const res = academicState.subjectTopics[subj.id];
            if (res && res.topics.length > 0) {
              subjectTopicPool.push(...res.topics.slice(0, 10));
            }
          }

          const validLegacy = Boolean(
            materials && materials.syllabus.trim() && materials.pyqs.length > 0
          );
          const hasAnyMaterials = subjectTopicPool.length > 0 || validLegacy;
          setHasMaterials(hasAnyMaterials);

          if (subjectTopicPool.length > 0) {
            setTopics(subjectTopicPool);
          } else if (validLegacy && materials) {
            const synchronized = await synchronizeTopicsWithMaterials(
              materials,
              existingTopics,
              { forceFresh: false }
            );
            if (
              !existingTopics ||
              synchronized.materialsUpdatedAt !==
                existingTopics.materialsUpdatedAt
            ) {
              await saveSavedTopics(synchronized);
            }
            if (active) {
              setTopics(synchronized.topics);
            }
          } else {
            setTopics([]);
          }

          if (active) {
            setPlan(hasAnyMaterials || storedPlan ? storedPlan : null);
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      fetchPlan();

      return () => {
        active = false;
      };
    }, [])
  );

  const handleToggleDayComplete = async (dayId: string) => {
    if (!plan) {
      return;
    }

    const updatedPlan: RevisionPlan = {
      ...plan,
      days: plan.days.map((day) =>
        day.id === dayId ? { ...day, completed: !day.completed } : day
      ),
      updatedAt: new Date().toISOString(),
    };

    setPlan(updatedPlan);
    await saveRevisionPlan(updatedPlan);
  };

  const handleSaveTaskEdit = (
    dayId: string,
    updates: {
      date: string;
      taskType: RevisionTaskType;
      estimatedMinutes: number;
      topics: string[];
      topicIds: string[];
    }
  ): string | null => {
    if (!plan) {
      return 'No active revision plan found.';
    }

    const result = updateScheduledTask(plan, dayId, updates, todayStr);
    if (result.error || !result.updatedPlan) {
      return result.error ?? 'Could not update task.';
    }

    setPlan(result.updatedPlan);
    saveRevisionPlan(result.updatedPlan).catch(() => {});
    setStatusMessage('Scheduled task updated.');
    return null;
  };

  const handleRegenerateRemaining = async () => {
    if (!plan) {
      return;
    }

    try {
      setRegenerating(true);
      setStatusMessage(null);
      const [academicState, materials, existingTopics] = await Promise.all([
        getInitializedAcademicState(),
        loadStudyMaterials(),
        loadSavedTopics(),
      ]);

      const selectedSubjectIds = plan.setup.selectedSubjectIds;
      const subjectPool: TopicAnalysisItem[] = [];
      for (const subj of academicState.subjects) {
        if (subj.status !== 'active') {
          continue;
        }
        if (
          selectedSubjectIds &&
          selectedSubjectIds.length > 0 &&
          !selectedSubjectIds.includes(subj.id)
        ) {
          continue;
        }
        const res = academicState.subjectTopics[subj.id];
        if (res && res.topics.length > 0) {
          subjectPool.push(...res.topics.slice(0, 10));
        }
      }

      let poolToUse = subjectPool;
      if (poolToUse.length === 0) {
        if (
          !materials ||
          !materials.syllabus.trim() ||
          materials.pyqs.length === 0
        ) {
          Alert.alert(
            'Missing Materials',
            'Please add syllabus and PYQs in My Subjects first.'
          );
          return;
        }
        const synchronized = await synchronizeTopicsWithMaterials(
          materials,
          existingTopics,
          { forceFresh: false }
        );
        poolToUse = synchronized.topics.slice(0, 10);
      }

      const updatedPlan = regenerateRemainingPlan(plan, poolToUse, todayStr);
      await saveRevisionPlan(updatedPlan);
      setPlan(updatedPlan);
      setTopics(poolToUse);
      setStatusMessage(
        'Remaining schedule updated from today while preserving completed tasks.'
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not regenerate remaining plan.';
      Alert.alert('Cannot Regenerate Plan', message);
    } finally {
      setRegenerating(false);
    }
  };

  const classified = useMemo(() => {
    if (!plan) {
      return { completed: [], pending: [], missed: [] };
    }
    return classifyPlanDays(plan.days, todayStr);
  }, [plan, todayStr]);

  const filterCounts: Record<PlanFilter, number> = {
    All: plan ? plan.days.length : 0,
    Pending: classified.pending.length,
    Missed: classified.missed.length,
    Completed: classified.completed.length,
  };

  const completedDaysCount = classified.completed.length;
  const totalDaysCount = plan ? plan.days.length : 0;
  const completionPercent =
    totalDaysCount > 0
      ? Math.round((completedDaysCount / totalDaysCount) * 100)
      : 0;

  const noRemainingTasks =
    Boolean(plan) &&
    totalDaysCount > 0 &&
    classified.pending.length === 0 &&
    classified.missed.length === 0;

  const daysUntilExam = plan
    ? diffDaysBetween(todayStr, plan.setup.examDate)
    : 0;

  const countdownLabel =
    daysUntilExam > 1
      ? `${daysUntilExam} days left`
      : daysUntilExam === 1
        ? '1 day left (Tomorrow)'
        : daysUntilExam === 0
          ? 'Exam is today!'
          : 'Exam date passed';

  const renderSection = (
    sectionTitle: string,
    daysList: RevisionPlanDay[],
    isMissedSection: boolean
  ) => {
    if (daysList.length === 0) {
      return null;
    }

    return (
      <View style={styles.groupBlock}>
        <View style={styles.groupHeader}>
          <Text style={[styles.groupTitle, { color: colors.text }]}>
            {sectionTitle} ({daysList.length})
          </Text>
        </View>
        <View style={styles.daysList}>
          {daysList.map((day) => (
            <PlanDayCard
              key={day.id}
              day={day}
              isToday={day.date === todayStr}
              isMissed={isMissedSection}
              onToggleComplete={handleToggleDayComplete}
              onEditTask={(item) => setEditingDay(item)}
            />
          ))}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['top']}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={[styles.eyebrow, { color: colors.orange }]}>
            EXAM REVISION SCHEDULE
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>
            Revision Plan
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Track completed, pending, and missed sessions, or edit any task.
          </Text>
        </View>

        {loading ? (
          <View
            style={[
              styles.stateCard,
              CardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.borderWarm,
              },
            ]}
          >
            <ActivityIndicator size="large" color={colors.orange} />
            <Text style={[styles.stateBody, { color: colors.textSecondary }]}>
              Loading your revision plan...
            </Text>
          </View>
        ) : !hasMaterials ? (
          <View
            style={[
              styles.stateCard,
              CardShadow,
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
                name="document-text-outline"
                size={30}
                color={colors.orange}
              />
            </View>
            <Text style={[styles.stateTitle, { color: colors.text }]}>
              No Syllabus & PYQs Yet
            </Text>
            <Text style={[styles.stateBody, { color: colors.textSecondary }]}>
              Add your course syllabus and at least 2 past papers before
              generating an exam revision plan.
            </Text>
            <PrimaryButton
              label="Open My Subjects"
              icon="library-outline"
              onPress={() => router.push('/subjects')}
              style={styles.fullWidth}
            />
          </View>
        ) : !plan ? (
          <View
            style={[
              styles.stateCard,
              CardShadow,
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
                name="calendar-outline"
                size={30}
                color={colors.orange}
              />
            </View>
            <Text style={[styles.stateTitle, { color: colors.text }]}>
              Create Your Revision Plan
            </Text>
            <Text style={[styles.stateBody, { color: colors.textSecondary }]}>
              Set your exam date and daily study time to turn your top repeated
              topics into a day-by-day schedule.
            </Text>
            <PrimaryButton
              label="Set Up Revision Plan"
              icon="sparkles-outline"
              onPress={() => router.push('/plan-setup')}
              style={styles.fullWidth}
            />
          </View>
        ) : (
          <>
            {/* Exam Countdown Card */}
            <View
              style={[
                styles.countdownCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <View style={styles.countdownTop}>
                <View
                  style={[
                    styles.countdownBadge,
                    { backgroundColor: colors.lightOrangeSoft },
                  ]}
                >
                  <Ionicons
                    name="hourglass-outline"
                    size={15}
                    color={colors.orange}
                  />
                  <Text
                    style={[
                      styles.countdownBadgeText,
                      { color: colors.orange },
                    ]}
                  >
                    {countdownLabel}
                  </Text>
                </View>

                <Pressable
                  onPress={() => router.push('/plan-setup')}
                  style={[
                    styles.editSetupButton,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons
                    name="options-outline"
                    size={14}
                    color={colors.text}
                  />
                  <Text style={[styles.editSetupText, { color: colors.text }]}>
                    Edit Setup
                  </Text>
                </Pressable>
              </View>

              <View style={styles.countdownMeta}>
                <View>
                  <Text
                    style={[styles.metaLabel, { color: colors.textSecondary }]}
                  >
                    Exam Date
                  </Text>
                  <Text style={[styles.metaValue, { color: colors.text }]}>
                    {formatDisplayDate(plan.setup.examDate)}
                  </Text>
                </View>
                <View style={styles.metaRight}>
                  <Text
                    style={[styles.metaLabel, { color: colors.textSecondary }]}
                  >
                    Daily Goal
                  </Text>
                  <Text style={[styles.metaValue, { color: colors.text }]}>
                    {plan.setup.dailyHours === 4
                      ? '4+ hrs/day'
                      : `${plan.setup.dailyHours} hr${
                          plan.setup.dailyHours === 1 ? '' : 's'
                        }/day`}
                  </Text>
                </View>
              </View>
            </View>

            {/* Plan Completion Progress Bar */}
            <View
              style={[
                styles.progressCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <View style={styles.progressHeader}>
                <Text style={[styles.progressTitle, { color: colors.text }]}>
                  Plan Progress
                </Text>
                <Text
                  style={[styles.progressPercent, { color: colors.orange }]}
                >
                  {completionPercent}%
                </Text>
              </View>

              <View
                style={[
                  styles.progressTrack,
                  { backgroundColor: colors.inputBg },
                ]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${completionPercent}%`,
                      backgroundColor: colors.orange,
                    },
                  ]}
                />
              </View>

              <Text
                style={[
                  styles.progressCaption,
                  { color: colors.textSecondary },
                ]}
              >
                {completedDaysCount} completed • {classified.pending.length}{' '}
                pending • {classified.missed.length} missed
              </Text>
            </View>

            {noRemainingTasks ? (
              <View
                style={[
                  styles.doneBanner,
                  {
                    backgroundColor: colors.successSoft,
                    borderColor: colors.success,
                  },
                ]}
              >
                <Ionicons
                  name="trophy-outline"
                  size={20}
                  color={colors.success}
                />
                <Text style={[styles.doneBannerText, { color: colors.success }]}>
                  No remaining tasks — you have completed every scheduled
                  session!
                </Text>
              </View>
            ) : null}

            {statusMessage ? (
              <View
                style={[
                  styles.successBanner,
                  { backgroundColor: colors.successSoft },
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color={colors.success}
                />
                <Text
                  style={[styles.successBannerText, { color: colors.success }]}
                >
                  {statusMessage}
                </Text>
              </View>
            ) : null}

            <PrimaryButton
              label="Regenerate Remaining Plan"
              icon="refresh-outline"
              variant="secondary"
              onPress={handleRegenerateRemaining}
              loading={regenerating}
            />

            {/* Status Filter Tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filtersRow}
            >
              {PLAN_FILTERS.map((filter) => {
                const active = activeFilter === filter;
                return (
                  <Pressable
                    key={filter}
                    onPress={() => setActiveFilter(filter)}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? colors.orange : colors.card,
                        borderColor: active
                          ? colors.orange
                          : colors.borderWarm,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        {
                          color: active ? '#FFFFFF' : colors.textSecondary,
                        },
                      ]}
                    >
                      {filter} ({filterCounts[filter]})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {activeFilter === 'All' ? (
              <View style={styles.sectionsWrap}>
                {renderSection('Missed Tasks', classified.missed, true)}
                {renderSection('Pending Tasks', classified.pending, false)}
                {renderSection('Completed Tasks', classified.completed, false)}
              </View>
            ) : activeFilter === 'Pending' ? (
              classified.pending.length > 0 ? (
                renderSection('Pending Tasks', classified.pending, false)
              ) : (
                <View
                  style={[
                    styles.stateCard,
                    CardShadow,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons
                    name="checkmark-done-outline"
                    size={28}
                    color={colors.success}
                  />
                  <Text style={[styles.stateTitle, { color: colors.text }]}>
                    No Pending Tasks
                  </Text>
                  <Text
                    style={[styles.stateBody, { color: colors.textSecondary }]}
                  >
                    You have no remaining upcoming tasks scheduled right now.
                  </Text>
                </View>
              )
            ) : activeFilter === 'Missed' ? (
              classified.missed.length > 0 ? (
                renderSection('Missed Tasks', classified.missed, true)
              ) : (
                <View
                  style={[
                    styles.stateCard,
                    CardShadow,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons
                    name="happy-outline"
                    size={28}
                    color={colors.success}
                  />
                  <Text style={[styles.stateTitle, { color: colors.text }]}>
                    No Missed Tasks
                  </Text>
                  <Text
                    style={[styles.stateBody, { color: colors.textSecondary }]}
                  >
                    Great work staying caught up with your study schedule!
                  </Text>
                </View>
              )
            ) : classified.completed.length > 0 ? (
              renderSection('Completed Tasks', classified.completed, false)
            ) : (
              <View
                style={[
                  styles.stateCard,
                  CardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                <Ionicons
                  name="checkbox-outline"
                  size={28}
                  color={colors.textSecondary}
                />
                <Text style={[styles.stateTitle, { color: colors.text }]}>
                  No Completed Tasks Yet
                </Text>
                <Text
                  style={[styles.stateBody, { color: colors.textSecondary }]}
                >
                  Tap the checkbox on any daily card to record completed study
                  sessions.
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>

      {plan ? (
        <EditPlanTaskModal
          key={editingDay?.id ?? 'task_modal_closed'}
          visible={editingDay !== null}
          plan={plan}
          day={editingDay}
          availableTopics={topics}
          onClose={() => setEditingDay(null)}
          onSave={handleSaveTaskEdit}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  header: {
    gap: 4,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  stateCard: {
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    borderWidth: 1,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  stateTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  stateBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  fullWidth: {
    alignSelf: 'stretch',
    marginTop: Spacing.xs,
  },
  countdownCard: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  countdownTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  countdownBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.pill,
  },
  countdownBadgeText: {
    fontSize: 13,
    fontWeight: '800',
  },
  editSetupButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
  },
  editSetupText: {
    fontSize: 12,
    fontWeight: '700',
  },
  countdownMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  metaValue: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  metaRight: {
    alignItems: 'flex-end',
  },
  progressCard: {
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  progressPercent: {
    fontSize: 15,
    fontWeight: '800',
  },
  progressTrack: {
    height: 10,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: Radius.pill,
  },
  progressCaption: {
    fontSize: 13,
  },
  doneBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
  },
  doneBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  successBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  filtersRow: {
    gap: Spacing.sm,
  },
  filterPill: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
  },
  filterPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  sectionsWrap: {
    gap: Spacing.lg,
  },
  groupBlock: {
    gap: Spacing.md,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  daysList: {
    gap: Spacing.md,
  },
});
