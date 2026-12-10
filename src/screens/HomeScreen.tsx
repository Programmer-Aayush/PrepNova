import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlaceholderFeatureCard } from '@/components/PlaceholderFeatureCard';
import { ProgressDashboard } from '@/components/ProgressDashboard';
import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { computeProgressSnapshot } from '@/services/progressService';
import { getInitializedAcademicState } from '@/services/subjectService';
import { loadRevisionPlan } from '@/storage/planStorage';
import { loadUserPreferences } from '@/storage/preferencesStorage';
import { loadSavedTopics } from '@/storage/topicsStorage';
import {
  AcademicStoreState,
  CURRENT_DATA_VERSION,
  ProgressSnapshot,
  TopicAnalysisItem,
  TopicAnalysisResult,
} from '@/types/planner';

export function HomeScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const [academicState, setAcademicState] = useState<AcademicStoreState | null>(
    null
  );
  const [studentName, setStudentName] = useState('');
  const [snapshot, setSnapshot] = useState<ProgressSnapshot>(() =>
    computeProgressSnapshot(null, null, null)
  );
  const [loading, setLoading] = useState(true);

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

  const activeSubjects =
    academicState && activeProfile
      ? academicState.subjects.filter(
          (s) => s.profileId === activeProfile.id && s.status === 'active'
        )
      : [];

  const activeSubjectIds = new Set(activeSubjects.map((s) => s.id));
  const syllabusUploadedCount =
    academicState?.syllabusDocs.filter(
      (d) =>
        activeSubjectIds.has(d.subjectId) &&
        (d.extractedText.trim().length > 0 || d.localFileUri.length > 0)
    ).length ?? 0;

  const pyqsUploadedCount =
    academicState?.pyqDocs.filter((d) => activeSubjectIds.has(d.subjectId))
      .length ?? 0;

  const hasAnySubjectMaterials =
    syllabusUploadedCount > 0 || pyqsUploadedCount > 0;

  const hasUnassigned = Boolean(
    academicState?.unassigned &&
      (academicState.unassigned.syllabusText ||
        academicState.unassigned.pyqs.length > 0)
  );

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
            PYQ REVISION PLANNER
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>
            {studentName ? `Hi, ${studentName}` : 'Study Dashboard'}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Organize subject-wise syllabi & PYQ PDFs, find repeated topics, and
            follow your revision plan.
          </Text>
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={colors.orange} />
          </View>
        ) : (
          <>
            {/* Compact My Subjects Overview */}
            <View
              style={[
                styles.subjectsCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <View style={styles.subjectsHeader}>
                <View style={styles.subjectsHeaderText}>
                  <Text
                    style={[
                      styles.profileEyebrow,
                      { color: colors.orange },
                    ]}
                  >
                    {activeProfile
                      ? `${activeProfile.courseName} • ${activeProfile.semester}`
                      : 'MY SUBJECTS'}
                  </Text>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    My Subjects Overview
                  </Text>
                </View>

                <Pressable
                  onPress={() => router.push('/academic-setup')}
                  style={[
                    styles.setupPill,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons
                    name="school-outline"
                    size={13}
                    color={colors.orange}
                  />
                  <Text style={[styles.setupPillText, { color: colors.text }]}>
                    Course / Sem
                  </Text>
                </Pressable>
              </View>

              <View style={styles.statsStrip}>
                <View
                  style={[
                    styles.statBox,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Text style={[styles.statVal, { color: colors.orange }]}>
                    {activeSubjects.length}
                  </Text>
                  <Text
                    style={[styles.statLbl, { color: colors.textSecondary }]}
                  >
                    Subjects
                  </Text>
                </View>

                <View
                  style={[
                    styles.statBox,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Text style={[styles.statVal, { color: colors.orange }]}>
                    {syllabusUploadedCount}
                  </Text>
                  <Text
                    style={[styles.statLbl, { color: colors.textSecondary }]}
                  >
                    Syllabi
                  </Text>
                </View>

                <View
                  style={[
                    styles.statBox,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Text style={[styles.statVal, { color: colors.orange }]}>
                    {pyqsUploadedCount}
                  </Text>
                  <Text
                    style={[styles.statLbl, { color: colors.textSecondary }]}
                  >
                    PYQs
                  </Text>
                </View>

                <View
                  style={[
                    styles.statBox,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Text style={[styles.statVal, { color: colors.orange }]}>
                    {snapshot.totalTopics}
                  </Text>
                  <Text
                    style={[styles.statLbl, { color: colors.textSecondary }]}
                  >
                    Topics
                  </Text>
                </View>
              </View>

              {activeSubjects.length > 0 ? (
                <View style={styles.shortcutsWrap}>
                  {activeSubjects.map((subj) => {
                    const hasSyl = Boolean(
                      academicState?.syllabusDocs.some(
                        (d) =>
                          d.subjectId === subj.id &&
                          (d.extractedText.trim() || d.localFileUri)
                      )
                    );
                    const hasPyqs = Boolean(
                      academicState?.pyqDocs.some(
                        (d) => d.subjectId === subj.id
                      )
                    );
                    const ready = hasSyl && hasPyqs;

                    return (
                      <Pressable
                        key={subj.id}
                        onPress={() => router.push(`/subject/${subj.id}`)}
                        style={[
                          styles.subjectChip,
                          {
                            backgroundColor: ready
                              ? colors.lightOrangeSoft
                              : colors.inputBg,
                            borderColor: ready
                              ? colors.orange
                              : colors.borderWarm,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.subjectChipCode,
                            { color: ready ? colors.orange : colors.text },
                          ]}
                        >
                          {subj.shortCode}
                        </Text>
                        {!hasSyl && !hasPyqs ? (
                          <Text
                            style={[
                              styles.subjectChipHint,
                              { color: colors.textSecondary },
                            ]}
                          >
                            + Add
                          </Text>
                        ) : (
                          <Ionicons
                            name={
                              ready
                                ? 'checkmark-circle'
                                : 'ellipse-outline'
                            }
                            size={13}
                            color={
                              ready ? colors.success : colors.orange
                            }
                          />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              <PrimaryButton
                label="Open My Subjects"
                icon="library-outline"
                onPress={() => router.push('/subjects')}
              />
            </View>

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

            <ProgressDashboard
              snapshot={snapshot}
              hasMaterials={hasAnySubjectMaterials || snapshot.totalTopics > 0}
              onSetupPlanPress={() => router.push('/plan-setup')}
              onViewPlanPress={() => router.push('/(tabs)/plan')}
            />
          </>
        )}

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Quick Shortcuts
          </Text>
        </View>

        <View style={styles.toolsList}>
          <Pressable
            onPress={() => router.push('/(tabs)/topics')}
            accessibilityRole="button"
          >
            <PlaceholderFeatureCard
              icon="bar-chart-outline"
              title="Subject-Wise Topic Finder"
              description="Inspect repeated topics by subject or across all subjects."
              badgeText={snapshot.totalTopics > 0 ? 'Ready' : 'Topics'}
            />
          </Pressable>
          <Pressable
            onPress={() => router.push('/(tabs)/plan')}
            accessibilityRole="button"
          >
            <PlaceholderFeatureCard
              icon="calendar-number-outline"
              title="Multi-Subject Revision Plan"
              description="Balance daily study tasks across your chosen subjects."
              badgeText={snapshot.hasPlan ? `${snapshot.completionPercent}%` : 'Setup'}
            />
          </Pressable>
          <Pressable
            onPress={() => router.push('/add-materials')}
            accessibilityRole="button"
          >
            <PlaceholderFeatureCard
              icon="document-text-outline"
              title="Quick Text Entry (Legacy)"
              description="Manage general syllabus and PYQ text directly."
              badgeText="Manual"
            />
          </Pressable>
        </View>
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
  loadingBox: {
    paddingVertical: Spacing.xxl,
    alignItems: 'center',
  },
  subjectsCard: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  subjectsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  subjectsHeaderText: {
    flex: 1,
    gap: 2,
  },
  profileEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  setupPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  setupPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  statsStrip: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  statBox: {
    flex: 1,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: 4,
    borderWidth: 1,
    alignItems: 'center',
  },
  statVal: {
    fontSize: 18,
    fontWeight: '800',
  },
  statLbl: {
    fontSize: 11,
    fontWeight: '600',
  },
  shortcutsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  subjectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  subjectChipCode: {
    fontSize: 13,
    fontWeight: '800',
  },
  subjectChipHint: {
    fontSize: 11,
    fontWeight: '600',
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
  sectionHeader: {
    marginTop: Spacing.xs,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  toolsList: {
    gap: Spacing.md,
  },
});
