import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  FrontHeroBackdrop,
  SUBJECT_CUBE_BY_CODE,
} from '@/components/FrontHeroBackdrop';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { computeSubjectMaterialStatus } from '@/services/academicPresetService';
import {
  diffDaysBetween,
  formatDisplayDate,
  getTodayDateString,
} from '@/services/planGeneratorService';
import { computeProgressSnapshot } from '@/services/progressService';
import { getInitializedAcademicState } from '@/services/subjectService';
import { loadRevisionPlan } from '@/storage/planStorage';
import { loadUserPreferences } from '@/storage/preferencesStorage';
import { loadSavedTopics } from '@/storage/topicsStorage';
import {
  AcademicStoreState,
  CURRENT_DATA_VERSION,
  ProgressSnapshot,
  RevisionPlan,
  RevisionPlanDay,
  Subject,
  TopicAnalysisItem,
  TopicAnalysisResult,
} from '@/types/planner';

type HeroSlideKey = 'readiness' | 'materials' | 'countdown';

const RING_PALETTE = [
  '#EC4899',
  '#38BDF8',
  '#10B981',
  '#8B5CF6',
  '#F97316',
  '#06B6D4',
];

const SUBJECT_ICON_MAP: Record<string, keyof typeof Ionicons.glyphMap> = {
  AM1: 'calculator-outline',
  AP1: 'planet-outline',
  AC1: 'flask-outline',
  EM: 'construct-outline',
  BEE: 'flash-outline',
  PCE: 'chatbubbles-outline',
};

export function HomeScreen() {
  const router = useRouter();
  const { colors, isDark } = useAppTheme();

  const [academicState, setAcademicState] = useState<AcademicStoreState | null>(
    null
  );
  const [plan, setPlan] = useState<RevisionPlan | null>(null);
  const [studentName, setStudentName] = useState('');
  const [snapshot, setSnapshot] = useState<ProgressSnapshot>(() =>
    computeProgressSnapshot(null, null, null)
  );
  const [loading, setLoading] = useState(true);
  const [heroSlide, setHeroSlide] = useState<HeroSlideKey>('readiness');

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function fetchDashboard() {
        setLoading(true);
        try {
          const [state, legacyTopics, storedPlan, prefs] = await Promise.all([
            getInitializedAcademicState(),
            loadSavedTopics(),
            loadRevisionPlan(),
            loadUserPreferences(),
          ]);

          const activeProfile =
            state.profiles.find((p) => p.id === state.activeProfileId) ??
            state.profiles[0];
          const activeSubjects = activeProfile
            ? state.subjects.filter(
                (s) =>
                  s.profileId === activeProfile.id && s.status === 'active'
              )
            : [];

          const combinedTopics: TopicAnalysisItem[] = [];
          for (const subj of activeSubjects) {
            const res = state.subjectTopics[subj.id];
            if (res?.topics) {
              combinedTopics.push(...res.topics);
            }
          }

          const effectiveTopicResult: TopicAnalysisResult | null =
            combinedTopics.length > 0
              ? {
                  version: CURRENT_DATA_VERSION,
                  topics: combinedTopics,
                  analyzedAt: new Date().toISOString(),
                  totalPyqsAnalyzed: state.pyqDocs.length,
                  providerName: 'Subject-Wise Analyzer',
                }
              : legacyTopics;

          if (active) {
            setAcademicState(state);
            setPlan(storedPlan);
            setStudentName(prefs.studentName);
            setSnapshot(
              computeProgressSnapshot(null, effectiveTopicResult, storedPlan)
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      fetchDashboard();

      return () => {
        active = false;
      };
    }, [])
  );

  const activeProfile =
    academicState?.profiles.find(
      (p) => p.id === academicState.activeProfileId
    ) ??
    academicState?.profiles[0] ??
    null;

  const activeSubjects: Subject[] = useMemo(() => {
    if (!academicState || !activeProfile) return [];
    return academicState.subjects.filter(
      (s) => s.profileId === activeProfile.id && s.status === 'active'
    );
  }, [academicState, activeProfile]);

  const activeSubjectIds = useMemo(
    () => new Set(activeSubjects.map((s) => s.id)),
    [activeSubjects]
  );

  const pyqsUploadedCount =
    academicState?.pyqDocs.filter((d) => activeSubjectIds.has(d.subjectId))
      .length ?? 0;

  const syllabusUploadedCount =
    academicState?.syllabusDocs.filter(
      (d) =>
        activeSubjectIds.has(d.subjectId) &&
        (d.extractedText.trim().length > 0 || d.localFileUri.length > 0)
    ).length ?? 0;

  const hasUnassigned = Boolean(
    academicState?.unassigned &&
      (academicState.unassigned.syllabusText ||
        academicState.unassigned.pyqs.length > 0)
  );

  const todayStr = getTodayDateString();
  const daysToExam = plan
    ? diffDaysBetween(todayStr, plan.setup.examDate)
    : null;

  const nextTaskDay: RevisionPlanDay | null = useMemo(() => {
    if (!plan || plan.days.length === 0) return null;
    return (
      plan.days.find((d) => !d.completed && d.date === todayStr) ??
      plan.days.find((d) => !d.completed && d.date > todayStr) ??
      plan.days.find((d) => !d.completed) ??
      null
    );
  }, [plan, todayStr]);

  // Surface tokens scoped to the Front Page design (Seekprotocol dark obsidian or Light equivalent)
  const frontBg = isDark ? '#07070B' : colors.background;
  const glassCard = isDark ? '#12121A' : colors.card;
  const glassSurface = isDark ? 'rgba(255,255,255,0.06)' : colors.inputBg;
  const glassBorder = isDark ? 'rgba(255,255,255,0.1)' : colors.borderWarm;
  const bannerPrimaryBg = colors.orange;

  const heroValue = useMemo(() => {
    if (heroSlide === 'readiness') {
      if (snapshot.hasPlan) {
        return {
          label: 'Revision readiness',
          main: `${snapshot.completionPercent}%`,
          sub: `${snapshot.completedTasks}/${snapshot.totalTasks} tasks`,
          chip: 'Plan',
        };
      }
      return {
        label: 'Study overview',
        main: `${snapshot.totalTopics}`,
        sub: snapshot.totalTopics === 1 ? 'topic' : 'topics',
        chip: 'Total',
      };
    }
    if (heroSlide === 'materials') {
      return {
        label: 'Uploaded materials',
        main: `${pyqsUploadedCount}`,
        sub: pyqsUploadedCount === 1 ? 'PYQ' : 'PYQs',
        chip: `${syllabusUploadedCount} syllabi`,
      };
    }
    return {
      label: 'Exam countdown',
      main:
        daysToExam !== null
          ? daysToExam >= 0
            ? `${daysToExam}d`
            : 'Done'
          : `${activeSubjects.length}`,
      sub:
        daysToExam !== null
          ? plan
            ? formatDisplayDate(plan.setup.examDate)
            : 'days left'
          : 'subjects',
      chip: daysToExam !== null ? 'Exam' : 'Active',
    };
  }, [
    heroSlide,
    snapshot,
    pyqsUploadedCount,
    syllabusUploadedCount,
    daysToExam,
    plan,
    activeSubjects.length,
  ]);

  const recentlyUpdatedSubjects = useMemo(() => {
    return activeSubjects
      .map((subj) => {
        const subjectPyqs =
          academicState?.pyqDocs.filter((d) => d.subjectId === subj.id) ?? [];
        const subjectSyllabus =
          academicState?.syllabusDocs.find((d) => d.subjectId === subj.id) ??
          null;
        const topicRes = academicState?.subjectTopics[subj.id] ?? null;
        const status = computeSubjectMaterialStatus({
          syllabusDoc: subjectSyllabus,
          pyqDocs: subjectPyqs,
          topicsResult: topicRes,
        });
        const aiDone = Boolean(academicState?.subjectAiAnalyses[subj.id]);
        return {
          subject: subj,
          pyqCount: subjectPyqs.length,
          topicCount: topicRes?.topics.length ?? 0,
          status,
          aiDone,
        };
      })
      .sort(
        (a, b) =>
          b.topicCount + b.pyqCount * 2 - (a.topicCount + a.pyqCount * 2)
      );
  }, [activeSubjects, academicState]);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: frontBg }]}
      edges={['top']}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Interactive 3D Cube Hero Stage */}
        <View style={styles.heroStage}>
          <FrontHeroBackdrop isDark={isDark} />

          {/* Top Floating Bar: Avatar Pill Left + Action Library Pill Right */}
          <View style={styles.topRow} pointerEvents="box-none">
            <Pressable
              onPress={() => router.push('/(tabs)/profile')}
              accessibilityRole="button"
              accessibilityLabel="Open Profile"
              style={[
                styles.topPillLeft,
                {
                  backgroundColor: glassSurface,
                  borderColor: glassBorder,
                },
              ]}
            >
              <View
                style={[
                  styles.avatarCircle,
                  { backgroundColor: colors.orange },
                ]}
              >
                <Ionicons name="sparkles" size={17} color="#FFFFFF" />
              </View>
              <View style={styles.profileLabelCol}>
                <Text
                  style={[styles.greetingText, { color: colors.text }]}
                  numberOfLines={1}
                >
                  {studentName ? `PrepNova • ${studentName}` : 'PrepNova'}
                </Text>
                <Text
                  style={[styles.semesterText, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {activeProfile
                    ? `${activeProfile.courseName} • ${activeProfile.semester}`
                    : 'Tap to set course'}
                </Text>
              </View>
            </Pressable>

            <View style={styles.topRightActions}>
              <Pressable
                onPress={() => router.push('/academic-setup')}
                accessibilityRole="button"
                accessibilityLabel="Switch course or semester"
                style={[
                  styles.iconCircleBtn,
                  {
                    backgroundColor: glassSurface,
                    borderColor: glassBorder,
                  },
                ]}
              >
                <Ionicons name="school-outline" size={18} color={colors.text} />
              </Pressable>

              <Pressable
                onPress={() => router.push('/subjects')}
                accessibilityRole="button"
                accessibilityLabel="Open My Subjects"
                style={[
                  styles.iconCircleBtn,
                  {
                    backgroundColor: glassSurface,
                    borderColor: glassBorder,
                  },
                ]}
              >
                <Ionicons
                  name="library-outline"
                  size={18}
                  color={colors.text}
                />
                {hasUnassigned || pyqsUploadedCount === 0 ? (
                  <View style={styles.badgeDot} />
                ) : null}
              </Pressable>
            </View>
          </View>

          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={colors.orange} />
            </View>
          ) : (
            <View style={styles.heroCenterOuter} pointerEvents="box-none">
              {/* Hero Metric Display (Tap to cycle, surrounding cubes remain clickable!) */}
              <Pressable
                onPress={() =>
                  setHeroSlide((prev) =>
                    prev === 'readiness'
                      ? 'materials'
                      : prev === 'materials'
                        ? 'countdown'
                        : 'readiness'
                  )
                }
                accessibilityRole="button"
                accessibilityLabel="Cycle study summary metric"
                style={[
                  styles.heroCenterCard,
                  {
                    backgroundColor: isDark
                      ? 'rgba(10, 10, 18, 0.52)'
                      : 'rgba(255, 248, 240, 0.72)',
                    borderColor: glassBorder,
                  },
                ]}
              >
                <Text
                  style={[styles.heroCaption, { color: colors.textSecondary }]}
                >
                  {heroValue.label}
                </Text>
                <View style={styles.heroNumberRow}>
                  <Text style={[styles.heroBigNum, { color: colors.text }]}>
                    {heroValue.main}
                  </Text>
                  <Text
                    style={[
                      styles.heroDecimalSub,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {heroValue.sub}
                  </Text>
                </View>

                <View style={styles.heroModeStrip}>
                  {(
                    [
                      { id: 'readiness', label: 'Plan' },
                      { id: 'materials', label: 'Materials' },
                      { id: 'countdown', label: 'Exam' },
                    ] as { id: HeroSlideKey; label: string }[]
                  ).map((mode) => {
                    const active = heroSlide === mode.id;
                    return (
                      <Pressable
                        key={mode.id}
                        onPress={() => setHeroSlide(mode.id)}
                        style={[
                          styles.heroPill,
                          {
                            backgroundColor: active
                              ? isDark
                                ? 'rgba(255, 30, 200, 0.28)'
                                : colors.lightOrangeSoft
                              : glassSurface,
                            borderColor: active ? colors.orange : glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.heroPillText,
                            { color: active ? colors.text : colors.textSecondary },
                          ]}
                        >
                          {mode.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Pressable>
            </View>
          )}
        </View>

        {loading ? null : (
          <>

            {/* Circular Subject Orbs Strip (Seekprotocol Quick Avatars Row) */}
            <View style={styles.sectionBlock}>
              <View style={styles.rowBetween}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  My Subjects
                </Text>
                <Pressable onPress={() => router.push('/subjects')} hitSlop={8}>
                  <Text style={[styles.seeAllText, { color: colors.orange }]}>
                    Manage all →
                  </Text>
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.orbsScroll}
              >
                {activeSubjects.map((subj, idx) => {
                  const pyqCount =
                    academicState?.pyqDocs.filter(
                      (d) => d.subjectId === subj.id
                    ).length ?? 0;
                  const topicsCount =
                    academicState?.subjectTopics[subj.id]?.topics.length ?? 0;
                  const cubeAsset =
                    SUBJECT_CUBE_BY_CODE[subj.shortCode.toUpperCase()];
                  const ringColor =
                    cubeAsset?.accent ?? RING_PALETTE[idx % RING_PALETTE.length];
                  const iconName =
                    SUBJECT_ICON_MAP[subj.shortCode.toUpperCase()] ??
                    'book-outline';

                  return (
                    <Pressable
                      key={subj.id}
                      onPress={() => router.push(`/subject/${subj.id}`)}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${subj.shortCode}`}
                      style={styles.orbItem}
                    >
                      <View style={styles.orbOuterWrap}>
                        <View
                          style={[
                            styles.orbRing,
                            {
                              borderColor:
                                topicsCount > 0 || pyqCount > 0 || cubeAsset
                                  ? ringColor
                                  : glassBorder,
                              backgroundColor: cubeAsset ? '#1B232E' : glassCard,
                            },
                          ]}
                        >
                          {cubeAsset ? (
                            <Image
                              source={cubeAsset.image}
                              contentFit="cover"
                              style={styles.orbArtwork}
                            />
                          ) : (
                            <Ionicons
                              name={iconName}
                              size={24}
                              color={
                                topicsCount > 0 || pyqCount > 0
                                  ? ringColor
                                  : colors.textSecondary
                              }
                            />
                          )}
                        </View>
                        <View
                          style={[
                            styles.orbCountPill,
                            {
                              backgroundColor:
                                pyqCount > 0
                                  ? isDark
                                    ? '#1F2937'
                                    : colors.charcoal
                                  : isDark
                                    ? '#27272A'
                                    : '#6B7280',
                            },
                          ]}
                        >
                          <Text style={styles.orbCountText}>
                            {pyqCount > 0 ? `${pyqCount} PYQ` : '+ Add'}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={[styles.orbCodeText, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {subj.shortCode}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Minimalist Featured CTA Card (Clean Light/Warm Orange) */}
            <Pressable
              onPress={() => {
                if (nextTaskDay) {
                  router.push('/(tabs)/plan');
                } else {
                  router.push('/subjects');
                }
              }}
              accessibilityRole="button"
              style={[
                styles.featuredBanner,
                CardShadow,
                { backgroundColor: bannerPrimaryBg },
              ]}
            >
              <View style={styles.bannerTopRow}>
                <View style={styles.bannerTitleCol}>
                  <Text style={styles.bannerTitle}>
                    {nextTaskDay
                      ? `${nextTaskDay.subjectShortCode ? `${nextTaskDay.subjectShortCode}: ` : ''}${nextTaskDay.taskType}`
                      : pyqsUploadedCount > 0
                        ? 'Analyze PYQs with AI'
                        : 'Upload Your First PYQ PDF'}
                  </Text>
                  <Text style={styles.bannerSubtitle} numberOfLines={2}>
                    {nextTaskDay
                      ? nextTaskDay.topics.slice(0, 2).join(', ')
                      : pyqsUploadedCount > 0
                        ? `${pyqsUploadedCount} paper(s) saved • Tap a subject to extract diagrams & trends`
                        : 'Scan or upload question papers — syllabus is completely optional'}
                  </Text>
                </View>

                <Ionicons
                  name="arrow-forward-circle"
                  size={28}
                  color="#FFFFFF"
                />
              </View>

              <View style={styles.bannerFooterRow}>
                <Text style={styles.bannerFooterMeta}>
                  {nextTaskDay
                    ? `${formatDisplayDate(nextTaskDay.date)} • ${nextTaskDay.estimatedMinutes} min`
                    : `${activeSubjects.length} Active Subjects • ${snapshot.totalTopics} Topics`}
                </Text>
                <Text style={styles.bannerFooterCta}>
                  {nextTaskDay ? 'Open Plan →' : 'Open Subjects →'}
                </Text>
              </View>
            </Pressable>

            {hasUnassigned ? (
              <Pressable
                onPress={() => router.push('/subjects')}
                style={[
                  styles.unassignedBanner,
                  {
                    backgroundColor: colors.lightOrangeSoft,
                    borderColor: colors.orange,
                  },
                ]}
              >
                <Ionicons
                  name="folder-open-outline"
                  size={18}
                  color={colors.orange}
                />
                <Text
                  style={[styles.unassignedBannerText, { color: colors.text }]}
                >
                  You have preserved legacy materials ready to assign to a
                  subject. Tap to review.
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={colors.orange}
                />
              </Pressable>
            ) : null}

            {/* Recent Subjects & Study Progress (Seekprotocol "Recent finds" List) */}
            <View style={styles.sectionBlock}>
              <View style={styles.rowBetween}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  Recent subjects & progress
                </Text>
                <Pressable
                  onPress={() =>
                    router.push(snapshot.hasPlan ? '/(tabs)/plan' : '/plan-setup')
                  }
                  hitSlop={8}
                >
                  <Text style={[styles.seeAllText, { color: colors.orange }]}>
                    {snapshot.hasPlan ? 'View plan →' : 'Build plan →'}
                  </Text>
                </Pressable>
              </View>

              <View
                style={[
                  styles.listCard,
                  {
                    backgroundColor: glassCard,
                    borderColor: glassBorder,
                  },
                ]}
              >
                {recentlyUpdatedSubjects.slice(0, 4).map((item, idx) => {
                  const cubeAsset =
                    SUBJECT_CUBE_BY_CODE[item.subject.shortCode.toUpperCase()];
                  const iconName =
                    SUBJECT_ICON_MAP[item.subject.shortCode.toUpperCase()] ??
                    'document-text-outline';
                  const ringColor =
                    cubeAsset?.accent ?? RING_PALETTE[idx % RING_PALETTE.length];
                  return (
                    <Pressable
                      key={item.subject.id}
                      onPress={() => router.push(`/subject/${item.subject.id}`)}
                      style={[
                        styles.recentRow,
                        idx < Math.min(recentlyUpdatedSubjects.length, 4) - 1
                          ? {
                              borderBottomWidth: 1,
                              borderBottomColor: glassBorder,
                            }
                          : undefined,
                      ]}
                    >
                      <View
                        style={[
                          styles.recentIconWrap,
                          {
                            backgroundColor: cubeAsset ? '#1B232E' : glassSurface,
                            borderColor: ringColor,
                          },
                        ]}
                      >
                        {cubeAsset ? (
                          <Image
                            source={cubeAsset.image}
                            contentFit="cover"
                            style={styles.recentArtwork}
                          />
                        ) : (
                          <Ionicons name={iconName} size={18} color={ringColor} />
                        )}
                      </View>

                      <View style={styles.recentMain}>
                        <Text
                          style={[styles.recentTitle, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {item.subject.shortCode} – {item.subject.name}
                        </Text>
                        <Text
                          style={[
                            styles.recentSub,
                            { color: colors.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {item.status}
                          {item.aiDone ? ' • AI Analyzed' : ''}
                        </Text>
                      </View>

                      <View style={styles.recentRight}>
                        <Text
                          style={[styles.recentValue, { color: colors.text }]}
                        >
                          {item.pyqCount} PYQ{item.pyqCount === 1 ? '' : 's'}
                        </Text>
                        <Text
                          style={[
                            styles.recentMeta,
                            { color: colors.textSecondary },
                          ]}
                        >
                          {item.topicCount} topics
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Compact Bento Stat Row */}
            <View style={styles.bentoRow}>
              <Pressable
                onPress={() => router.push('/(tabs)/topics')}
                style={[
                  styles.bentoCard,
                  {
                    backgroundColor: glassCard,
                    borderColor: glassBorder,
                  },
                ]}
              >
                <Text
                  style={[styles.bentoLabel, { color: colors.textSecondary }]}
                >
                  High Priority
                </Text>
                <Text style={[styles.bentoVal, { color: colors.orange }]}>
                  {snapshot.highPriorityTopics}
                </Text>
                <Text
                  style={[styles.bentoSub, { color: colors.textSecondary }]}
                >
                  of {snapshot.totalTopics} topics
                </Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  router.push(snapshot.hasPlan ? '/(tabs)/plan' : '/plan-setup')
                }
                style={[
                  styles.bentoCard,
                  {
                    backgroundColor: glassCard,
                    borderColor: glassBorder,
                  },
                ]}
              >
                <Text
                  style={[styles.bentoLabel, { color: colors.textSecondary }]}
                >
                  {snapshot.hasPlan ? 'Tasks Done' : 'Revision Plan'}
                </Text>
                <Text style={[styles.bentoVal, { color: colors.success }]}>
                  {snapshot.hasPlan ? `${snapshot.completedTasks}` : 'Setup'}
                </Text>
                <Text
                  style={[styles.bentoSub, { color: colors.textSecondary }]}
                >
                  {snapshot.hasPlan
                    ? `${snapshot.pendingTasks} pending • ${snapshot.missedTasks} missed`
                    : 'Generate daily schedule'}
                </Text>
              </Pressable>
            </View>

            {/* Quick Workspace Action */}
            <Pressable
              onPress={() => router.push('/combined-syllabus')}
              style={[
                styles.combinedBtn,
                {
                  backgroundColor: glassCard,
                  borderColor: glassBorder,
                },
              ]}
            >
              <Ionicons
                name="layers-outline"
                size={18}
                color={colors.orange}
              />
              <Text style={[styles.combinedBtnText, { color: colors.text }]}>
                Combined Semester Syllabus & Text Entry
              </Text>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={colors.textSecondary}
              />
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 0,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  heroStage: {
    position: 'relative',
    marginHorizontal: -Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
    minHeight: 332,
    justifyContent: 'space-between',
  },
  heroCenterOuter: {
    alignItems: 'center',
    paddingTop: Spacing.lg,
  },
  heroCenterCard: {
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 24,
    borderWidth: 1,
    gap: 5,
  },
  heroModeStrip: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  topPillLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 6,
    paddingLeft: 6,
    paddingRight: 12,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  profileLabelCol: {
    flex: 1,
    gap: 1,
  },
  greetingText: {
    fontSize: 13,
    fontWeight: '700',
  },
  semesterText: {
    fontSize: 11,
    fontWeight: '500',
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  iconCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDot: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#FACC15',
  },
  loadingBox: {
    paddingVertical: Spacing.xxl,
    alignItems: 'center',
  },
  heroCenter: {
    alignItems: 'center',
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
    gap: 6,
  },
  heroCaption: {
    fontSize: 13,
    fontWeight: '600',
  },
  heroNumberRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  heroBigNum: {
    fontSize: 44,
    fontWeight: '900',
    letterSpacing: -1,
  },
  heroDecimalSub: {
    fontSize: 16,
    fontWeight: '700',
  },
  heroPill: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    borderWidth: 1,
    marginTop: 2,
  },
  heroPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sectionBlock: {
    gap: Spacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  orbsScroll: {
    gap: 14,
    paddingVertical: 4,
  },
  orbItem: {
    alignItems: 'center',
    width: 72,
    gap: 6,
  },
  orbOuterWrap: {
    position: 'relative',
  },
  orbRing: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  orbArtwork: {
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.28 }, { translateY: -2 }],
  },
  orbCountPill: {
    position: 'absolute',
    top: -3,
    right: -6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.pill,
  },
  orbCountText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  orbCodeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  featuredBanner: {
    borderRadius: 22,
    padding: Spacing.lg,
    minHeight: 142,
    justifyContent: 'space-between',
    overflow: 'hidden',
    position: 'relative',
  },
  bannerBlobRight: {
    position: 'absolute',
    right: -30,
    top: -25,
    width: 170,
    height: 170,
    borderRadius: 85,
    opacity: 0.72,
  },
  bannerBlobBottom: {
    position: 'absolute',
    left: -30,
    bottom: -45,
    width: 160,
    height: 120,
    borderRadius: 80,
    opacity: 0.42,
  },
  bannerBgEmblem: {
    position: 'absolute',
    right: 16,
    top: 22,
  },
  bannerTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  bannerTitleCol: {
    flex: 1,
    gap: 5,
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 25,
  },
  bannerSubtitle: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EF4444',
  },
  liveBadgeText: {
    color: '#111827',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  bannerFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.md,
    gap: Spacing.sm,
  },
  bannerFooterMeta: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  bannerFooterCta: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  unassignedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  unassignedBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  listCard: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 13,
  },
  recentIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  recentArtwork: {
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.28 }, { translateY: -2 }],
  },
  recentMain: {
    flex: 1,
    gap: 2,
  },
  recentTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  recentSub: {
    fontSize: 12,
  },
  recentRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  recentValue: {
    fontSize: 13,
    fontWeight: '800',
  },
  recentMeta: {
    fontSize: 11,
    fontWeight: '500',
  },
  bentoRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  bentoCard: {
    flex: 1,
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 4,
  },
  bentoLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  bentoVal: {
    fontSize: 26,
    fontWeight: '900',
  },
  bentoSub: {
    fontSize: 11,
    lineHeight: 16,
  },
  combinedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    borderRadius: Radius.xl,
    borderWidth: 1,
  },
  combinedBtnText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
});
