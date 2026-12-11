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
        <View style={styles.topHeaderRow}>
          <View style={styles.header}>
            <Text style={[styles.eyebrow, { color: colors.orange }]}>
              EXAM REVISION SCHEDULE
            </Text>
            <Text style={[styles.title, { color: colors.text }]}>
              Revision Planner
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/plan-setup')}
            style={[
              styles.headerActionIcon,
              {
                backgroundColor: colors.card,
                borderColor: colors.borderWarm,
              },
            ]}
            accessibilityLabel="Plan setup"
          >
            <Ionicons name="calendar-outline" size={20} color={colors.orange} />
          </Pressable>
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
            {/* Warm Hero Exam Countdown Banner */}
            <View
              style={[
                styles.heroBanner,
                CardShadow,
                {
                  backgroundColor: colors.lightOrangeSoft,
                  borderColor: colors.lightOrange,
                },
              ]}
            >
              <View
                style={[
                  styles.calendarTile,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                <View
                  style={[
                    styles.calendarTileTop,
                    { backgroundColor: colors.orange },
                  ]}
                >
                  <Text style={styles.calendarMonthText}>
                    {new Date(`${plan.setup.examDate}T00:00:00`)
                      .toLocaleDateString('en-US', { month: 'short' })
                      .toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.calendarDayText, { color: colors.text }]}>
                  {new Date(`${plan.setup.examDate}T00:00:00`).getDate()}
                </Text>
              </View>

              <View style={styles.heroBannerCopy}>
                <Text style={[styles.heroHeadline, { color: colors.text }]}>
                  {daysUntilExam > 0
                    ? `Exam in ${daysUntilExam} Day${daysUntilExam === 1 ? '' : 's'}`
                    : countdownLabel}
                </Text>
                <Text
                  style={[
                    styles.heroTagline,
                    { color: colors.textSecondary },
                  ]}
                >
                  {noRemainingTasks
                    ? 'Every scheduled session completed!'
                    : "Let's prepare with focus!"}
                </Text>
                <View style={styles.heroMetaRow}>
                  <View
                    style={[
                      styles.heroChip,
                      { backgroundColor: colors.card },
                    ]}
                  >
                    <Ionicons
                      name="time-outline"
                      size={12}
                      color={colors.orange}
                    />
                    <Text style={[styles.heroChipText, { color: colors.text }]}>
                      {plan.setup.dailyHours === 4
                        ? '4+ hrs/day'
                        : `${plan.setup.dailyHours} hr${
                            plan.setup.dailyHours === 1 ? '' : 's'
                          }/day`}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.heroChip,
                      { backgroundColor: colors.card },
                    ]}
                  >
                    <Ionicons
                      name="calendar-clear-outline"
                      size={12}
                      color={colors.orange}
                    />
                    <Text style={[styles.heroChipText, { color: colors.text }]}>
                      {formatDisplayDate(plan.setup.examDate)}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Your Study Plan Summary Card */}
            <View
              style={[
                styles.studyPlanCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <View style={styles.studyPlanHeader}>
                <Text style={[styles.progressTitle, { color: colors.text }]}>
                  Your Study Plan
                </Text>
                <Pressable onPress={() => router.push('/plan-setup')}>
                  <Text
                    style={[styles.editLinkText, { color: colors.orange }]}
                  >
                    Edit Setup →
                  </Text>
                </Pressable>
              </View>

              <View style={styles.studyPlanBody}>
                <View
                  style={[
                    styles.percentRingOuter,
                    {
                      borderColor: colors.lightOrangeSoft,
                      backgroundColor: colors.inputBg,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.percentRingInner,
                      { borderColor: colors.orange },
                    ]}
                  >
                    <Text
                      style={[
                        styles.percentRingValue,
                        { color: colors.text },
                      ]}
                    >
                      {completionPercent}%
                    </Text>
                    <Text
                      style={[
                        styles.percentRingSub,
                        { color: colors.textSecondary },
                      ]}
                    >
                      Done
                    </Text>
                  </View>
                </View>

                <View style={styles.previewTasksCol}>
                  {(classified.pending.length > 0
                    ? classified.pending
                    : plan.days
                  )
                    .slice(0, 3)
                    .map((previewDay) => {
                      const mainTopic =
                        previewDay.topics[0] ?? previewDay.taskType;
                      const shortCode = previewDay.subjectShortCode;
                      return (
                        <View
                          key={previewDay.id}
                          style={styles.previewTaskRow}
                        >
                          <Ionicons
                            name={
                              previewDay.completed
                                ? 'checkmark-circle'
                                : 'ellipse-outline'
                            }
                            size={16}
                            color={
                              previewDay.completed
                                ? colors.success
                                : colors.orange
                            }
                          />
                          <Text
                            style={[
                              styles.previewTaskText,
                              { color: colors.text },
                            ]}
                            numberOfLines={1}
                          >
                            {shortCode ? `${shortCode} – ` : ''}
                            {mainTopic}
                          </Text>
                        </View>
                      );
                    })}
                  <Text
                    style={[
                      styles.progressCaption,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {completedDaysCount} done • {classified.pending.length}{' '}
                    pending • {classified.missed.length} missed
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.progressTrack,
                  { backgroundColor: colors.lightOrangeSoft },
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

              <Pressable
                onPress={() => {
                  if (classified.pending.length > 0) {
                    setActiveFilter('Pending');
                    setEditingDay(classified.pending[0]);
                  } else {
                    setActiveFilter('All');
                  }
                }}
                style={({ pressed }) => [
                  styles.continueCta,
                  {
                    backgroundColor: colors.orange,
                    opacity: pressed ? 0.9 : 1,
                  },
                ]}
              >
                <Text style={styles.continueCtaText}>
                  {classified.pending.length > 0
                    ? 'Continue Studying'
                    : 'Review All Sessions'}
                </Text>
                <Ionicons name="play" size={14} color="#FFFFFF" />
              </Pressable>
            </View>

            {/* Quick Actions 3-Card Row */}
            <View style={styles.quickSection}>
              <Text style={[styles.quickTitle, { color: colors.text }]}>
                Quick Actions
              </Text>
              <View style={styles.quickGrid}>
                <Pressable
                  onPress={handleRegenerateRemaining}
                  disabled={regenerating}
                  style={[
                    styles.quickCard,
                    CardShadow,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.quickIconWrap,
                      { backgroundColor: colors.lightOrangeSoft },
                    ]}
                  >
                    {regenerating ? (
                      <ActivityIndicator size="small" color={colors.orange} />
                    ) : (
                      <Ionicons
                        name="refresh-outline"
                        size={20}
                        color={colors.orange}
                      />
                    )}
                  </View>
                  <Text style={[styles.quickLabel, { color: colors.text }]}>
                    Regenerate Plan
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => router.push('/plan-setup')}
                  style={[
                    styles.quickCard,
                    CardShadow,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.quickIconWrap,
                      { backgroundColor: colors.successSoft },
                    ]}
                  >
                    <Ionicons
                      name="options-outline"
                      size={20}
                      color={colors.success}
                    />
                  </View>
                  <Text style={[styles.quickLabel, { color: colors.text }]}>
                    Adjust Schedule
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => router.push('/(tabs)/topics')}
                  style={[
                    styles.quickCard,
                    CardShadow,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.quickIconWrap,
                      { backgroundColor: colors.lightOrangeSoft },
                    ]}
                  >
                    <Ionicons
                      name="bar-chart-outline"
                      size={20}
                      color={colors.orange}
                    />
                  </View>
                  <Text style={[styles.quickLabel, { color: colors.text }]}>
                    View Topics
                  </Text>
                </Pressable>
              </View>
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
  topHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  header: {
    flex: 1,
    gap: 3,
  },
  headerActionIcon: {
    width: 42,
    height: 42,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
  },
  heroBanner: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  calendarTile: {
    width: 68,
    height: 74,
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
  },
  calendarTileTop: {
    width: '100%',
    paddingVertical: 4,
    alignItems: 'center',
  },
  calendarMonthText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  calendarDayText: {
    fontSize: 26,
    fontWeight: '800',
    marginTop: 4,
  },
  heroBannerCopy: {
    flex: 1,
    gap: 4,
  },
  heroHeadline: {
    fontSize: 21,
    fontWeight: '800',
  },
  heroTagline: {
    fontSize: 13,
    fontStyle: 'italic',
    fontWeight: '500',
  },
  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  heroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  heroChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  studyPlanCard: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  studyPlanHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editLinkText: {
    fontSize: 13,
    fontWeight: '700',
  },
  studyPlanBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  percentRingOuter: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 6,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  percentRingInner: {
    width: '100%',
    height: '100%',
    borderRadius: 40,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  percentRingValue: {
    fontSize: 19,
    fontWeight: '800',
  },
  percentRingSub: {
    fontSize: 10,
    fontWeight: '600',
  },
  previewTasksCol: {
    flex: 1,
    gap: 6,
  },
  previewTaskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewTaskText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  continueCta: {
    borderRadius: Radius.pill,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  continueCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  quickSection: {
    gap: Spacing.sm,
  },
  quickTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  quickGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  quickCard: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: 1,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    alignItems: 'center',
    gap: 8,
  },
  quickIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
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
  progressTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  progressTrack: {
    height: 8,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: Radius.pill,
  },
  progressCaption: {
    fontSize: 12,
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
