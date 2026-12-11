import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { TopicCard } from '@/components/TopicCard';
import { TopicDetailModal } from '@/components/TopicDetailModal';
import { TopicFrequencyChart } from '@/components/TopicFrequencyChart';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import {
  getInitializedAcademicState,
  runSubjectTopicAnalysis,
  updateSubjectManualTopic,
} from '@/services/subjectService';
import {
  applyManualTopicUpdate,
  sortTopicItems,
  synchronizeTopicsWithMaterials,
} from '@/services/topicAnalysisService';
import { loadStudyMaterials } from '@/storage/materialsStorage';
import { loadSavedTopics, saveSavedTopics } from '@/storage/topicsStorage';
import {
  AcademicStoreState,
  StudyMaterials,
  Subject,
  TopicAnalysisItem,
  TopicAnalysisResult,
  TopicPriority,
  TopicPriorityFilter,
} from '@/types/planner';

const PRIORITY_FILTERS: TopicPriorityFilter[] = [
  'All',
  'High',
  'Medium',
  'Low',
];
const MAX_DISPLAY_TOPICS = 10;

export function TopicsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ subjectId?: string }>();
  const { colors } = useAppTheme();

  const [academicState, setAcademicState] = useState<AcademicStoreState | null>(
    null
  );
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>(
    params.subjectId ?? 'ALL'
  );
  const [legacyMaterials, setLegacyMaterials] = useState<StudyMaterials | null>(
    null
  );
  const [legacyAnalysis, setLegacyAnalysis] =
    useState<TopicAnalysisResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] =
    useState<TopicPriorityFilter>('All');
  const [editingTopic, setEditingTopic] = useState<TopicAnalysisItem | null>(
    null
  );
  const [confirmFreshVisible, setConfirmFreshVisible] = useState(false);

  const loadAllTopics = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [state, materials, savedLegacy] = await Promise.all([
        getInitializedAcademicState(),
        loadStudyMaterials(),
        loadSavedTopics(),
      ]);

      setAcademicState(state);
      setLegacyMaterials(materials);

      // Keep legacy analysis synced if no subject-wise topics exist yet.
      if (
        materials &&
        materials.syllabus.trim() &&
        materials.pyqs.length > 0
      ) {
        const synced = await synchronizeTopicsWithMaterials(
          materials,
          savedLegacy,
          { forceFresh: false }
        );
        if (
          !savedLegacy ||
          synced.materialsUpdatedAt !== savedLegacy.materialsUpdatedAt
        ) {
          await saveSavedTopics(synced);
        }
        setLegacyAnalysis(synced);
      } else {
        setLegacyAnalysis(null);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to load topic analysis.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setStatusMessage(null);
      if (params.subjectId) {
        setSelectedSubjectFilter(params.subjectId);
      }
      loadAllTopics();
    }, [loadAllTopics, params.subjectId])
  );

  const activeProfile =
    academicState?.profiles.find(
      (p) => p.id === academicState.activeProfileId
    ) ??
    academicState?.profiles[0] ??
    null;

  const activeSubjects: Subject[] = useMemo(() => {
    if (!academicState || !activeProfile) {
      return [];
    }
    return academicState.subjects.filter(
      (s) => s.profileId === activeProfile.id && s.status === 'active'
    );
  }, [academicState, activeProfile]);

  const effectiveSubjectFilter = useMemo(() => {
    if (selectedSubjectFilter === 'ALL') {
      return 'ALL';
    }
    return activeSubjects.some((s) => s.id === selectedSubjectFilter)
      ? selectedSubjectFilter
      : 'ALL';
  }, [selectedSubjectFilter, activeSubjects]);

  const selectedSubject = useMemo(
    () => activeSubjects.find((s) => s.id === effectiveSubjectFilter) ?? null,
    [activeSubjects, effectiveSubjectFilter]
  );

  // Build subject-wise top 10 lists without ever merging topics across subjects.
  const subjectBuckets = useMemo(() => {
    if (!academicState) {
      return [];
    }
    const targetSubjects = selectedSubject ? [selectedSubject] : activeSubjects;

    return targetSubjects
      .map((subj) => {
        const result = academicState.subjectTopics[subj.id];
        const topics = result ? result.topics.slice(0, MAX_DISPLAY_TOPICS) : [];
        return {
          subject: subj,
          topics,
        };
      })
      .filter((bucket) => bucket.topics.length > 0);
  }, [academicState, activeSubjects, selectedSubject]);

  const usingLegacyFallback =
    effectiveSubjectFilter === 'ALL' &&
    subjectBuckets.length === 0 &&
    Boolean(legacyAnalysis && legacyAnalysis.topics.length > 0);

  const combinedVisiblePool: TopicAnalysisItem[] = useMemo(() => {
    if (usingLegacyFallback && legacyAnalysis) {
      return legacyAnalysis.topics.slice(0, MAX_DISPLAY_TOPICS);
    }
    if (selectedSubject) {
      return subjectBuckets[0]?.topics ?? [];
    }
    return sortTopicItems(subjectBuckets.flatMap((b) => b.topics)).slice(
      0,
      MAX_DISPLAY_TOPICS
    );
  }, [usingLegacyFallback, legacyAnalysis, selectedSubject, subjectBuckets]);

  const filterCounts = useMemo(() => {
    const sourceTopics =
      effectiveSubjectFilter === 'ALL' && !usingLegacyFallback
        ? subjectBuckets.flatMap((b) => b.topics)
        : combinedVisiblePool;

    const counts: Record<TopicPriorityFilter, number> = {
      All: sourceTopics.length,
      High: 0,
      Medium: 0,
      Low: 0,
    };
    for (const topic of sourceTopics) {
      counts[topic.priority] += 1;
    }
    return counts;
  }, [
    effectiveSubjectFilter,
    usingLegacyFallback,
    subjectBuckets,
    combinedVisiblePool,
  ]);

  const matchesSearchAndPriority = useCallback(
    (topic: TopicAnalysisItem): boolean => {
      if (selectedFilter !== 'All' && topic.priority !== selectedFilter) {
        return false;
      }
      const norm = searchQuery.trim().toLowerCase();
      if (!norm) {
        return true;
      }
      return (
        topic.topicName.toLowerCase().includes(norm) ||
        topic.moduleName.toLowerCase().includes(norm) ||
        (topic.subjectShortCode ?? '').toLowerCase().includes(norm) ||
        (topic.relatedKeywords ?? []).some((kw) =>
          kw.toLowerCase().includes(norm)
        )
      );
    },
    [selectedFilter, searchQuery]
  );

  const filteredBuckets = useMemo(
    () =>
      subjectBuckets
        .map((bucket) => ({
          subject: bucket.subject,
          topics: bucket.topics.filter(matchesSearchAndPriority),
        }))
        .filter((bucket) => bucket.topics.length > 0),
    [subjectBuckets, matchesSearchAndPriority]
  );

  const filteredLegacyTopics = useMemo(
    () => combinedVisiblePool.filter(matchesSearchAndPriority),
    [combinedVisiblePool, matchesSearchAndPriority]
  );

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedFilter('All');
  };

  const handleSaveTopicEdit = async (
    topicId: string,
    updates: {
      topicName: string;
      priority: TopicPriority;
      relatedKeywords: string[];
    }
  ) => {
    if (usingLegacyFallback && legacyAnalysis) {
      const updated = applyManualTopicUpdate(
        legacyAnalysis,
        legacyMaterials,
        topicId,
        updates
      );
      setLegacyAnalysis(updated);
      await saveSavedTopics(updated);
      setStatusMessage('Topic updated and saved.');
      return;
    }

    const targetSubjectId =
      editingTopic?.subjectId ?? selectedSubject?.id;
    if (!targetSubjectId) {
      return;
    }

    const nextState = await updateSubjectManualTopic(
      targetSubjectId,
      topicId,
      updates
    );
    setAcademicState(nextState);
    setStatusMessage('Subject topic updated and saved.');
  };

  const executeFreshAnalysis = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      if (selectedSubject) {
        const { state } = await runSubjectTopicAnalysis(
          selectedSubject.id,
          true
        );
        setAcademicState(state);
        setStatusMessage(
          `Fresh analysis completed for ${selectedSubject.shortCode}.`
        );
      } else if (usingLegacyFallback && legacyMaterials) {
        const synced = await synchronizeTopicsWithMaterials(
          legacyMaterials,
          legacyAnalysis,
          { forceFresh: true }
        );
        await saveSavedTopics(synced);
        setLegacyAnalysis(synced);
        setStatusMessage('Fresh topic analysis completed.');
      } else if (academicState) {
        let nextState = academicState;
        for (const subj of activeSubjects) {
          const hasPyqs = nextState.pyqDocs.some(
            (d) => d.subjectId === subj.id && d.extractedText.trim()
          );
          if (hasPyqs) {
            const res = await runSubjectTopicAnalysis(subj.id, true);
            nextState = res.state;
          }
        }
        setAcademicState(nextState);
        setStatusMessage('Fresh analysis completed for ready subjects.');
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not run fresh analysis.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRequestFreshAnalysis = () => {
    const pool = usingLegacyFallback
      ? legacyAnalysis?.topics ?? []
      : subjectBuckets.flatMap((b) => b.topics);
    if (pool.some((t) => t.isManuallyEdited)) {
      setConfirmFreshVisible(true);
      return;
    }
    executeFreshAnalysis();
  };

  const hasAnyAnalyzedResults =
    subjectBuckets.length > 0 || usingLegacyFallback;

  const hasAnyFilteredResults = usingLegacyFallback
    ? filteredLegacyTopics.length > 0
    : filteredBuckets.length > 0;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['top']}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.headerTopRow}>
            <Text style={[styles.eyebrow, { color: colors.orange }]}>
              SUBJECT-WISE TOPIC FINDER
            </Text>
            {hasAnyAnalyzedResults ? (
              <Pressable
                onPress={handleRequestFreshAnalysis}
                style={[
                  styles.refreshPill,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                <Ionicons
                  name="refresh-outline"
                  size={13}
                  color={colors.orange}
                />
                <Text style={[styles.refreshText, { color: colors.text }]}>
                  Fresh Analysis
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={[styles.title, { color: colors.text }]}>
            Top Repeated Topics
          </Text>
          <View
            style={[
              styles.heroFocusCard,
              CardShadow,
              {
                backgroundColor: colors.lightOrangeSoft,
                borderColor: colors.lightOrange,
              },
            ]}
          >
            <View
              style={[
                styles.heroTrophyBadge,
                { backgroundColor: colors.card },
              ]}
            >
              <Ionicons name="trophy" size={24} color={colors.orange} />
            </View>
            <View style={styles.heroFocusBody}>
              <Text style={[styles.heroFocusTitle, { color: colors.text }]}>
                Focus on these high-priority topics!
              </Text>
              <Text
                style={[styles.heroFocusSub, { color: colors.textSecondary }]}
              >
                {selectedSubject
                  ? `${selectedSubject.shortCode} – ${selectedSubject.name}`
                  : 'Topics are analyzed separately per subject without merging.'}
              </Text>
            </View>
          </View>
        </View>

        {/* Subject Filter Strip */}
        {activeSubjects.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.subjectFilterRow}
          >
            <Pressable
              onPress={() => setSelectedSubjectFilter('ALL')}
              style={[
                styles.subjectPill,
                {
                  backgroundColor:
                    effectiveSubjectFilter === 'ALL'
                      ? colors.orange
                      : colors.card,
                  borderColor:
                    effectiveSubjectFilter === 'ALL'
                      ? colors.orange
                      : colors.borderWarm,
                },
              ]}
            >
              <Text
                style={[
                  styles.subjectPillText,
                  {
                    color:
                      effectiveSubjectFilter === 'ALL'
                        ? '#FFFFFF'
                        : colors.text,
                  },
                ]}
              >
                All Subjects
              </Text>
            </Pressable>

            {activeSubjects.map((subj) => {
              const active = effectiveSubjectFilter === subj.id;
              return (
                <Pressable
                  key={subj.id}
                  onPress={() => setSelectedSubjectFilter(subj.id)}
                  style={[
                    styles.subjectPill,
                    {
                      backgroundColor: active ? colors.orange : colors.card,
                      borderColor: active ? colors.orange : colors.borderWarm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.subjectPillText,
                      { color: active ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {subj.shortCode}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {statusMessage ? (
          <View
            style={[
              styles.statusBanner,
              {
                backgroundColor: colors.successSoft,
                borderColor: colors.success,
              },
            ]}
          >
            <Ionicons
              name="checkmark-circle"
              size={17}
              color={colors.success}
            />
            <Text style={[styles.statusBannerText, { color: colors.success }]}>
              {statusMessage}
            </Text>
          </View>
        ) : null}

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
            <Text style={[styles.stateTitle, { color: colors.text }]}>
              Loading Subject Topics
            </Text>
          </View>
        ) : errorMessage ? (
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
              name="alert-circle-outline"
              size={30}
              color={colors.danger}
            />
            <Text style={[styles.stateTitle, { color: colors.text }]}>
              Analysis Error
            </Text>
            <Text style={[styles.stateBody, { color: colors.textSecondary }]}>
              {errorMessage}
            </Text>
            <PrimaryButton
              label="Retry"
              icon="refresh-outline"
              onPress={loadAllTopics}
              style={styles.fullButton}
            />
          </View>
        ) : !hasAnyAnalyzedResults ? (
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
                name="documents-outline"
                size={30}
                color={colors.orange}
              />
            </View>
            <Text style={[styles.stateTitle, { color: colors.text }]}>
              {selectedSubject
                ? `No Topics Analyzed for ${selectedSubject.shortCode}`
                : 'No Subject Topics Analyzed Yet'}
            </Text>
            <Text style={[styles.stateBody, { color: colors.textSecondary }]}>
              {selectedSubject
                ? `Upload ${selectedSubject.shortCode}'s syllabus PDF and at least one PYQ paper (or enter text manually) to view repeated topics.`
                : 'Open a subject in My Subjects and add its syllabus and PYQs to calculate subject-wise topic frequencies.'}
            </Text>
            <PrimaryButton
              label={
                selectedSubject
                  ? `Open ${selectedSubject.shortCode} Materials`
                  : 'Open My Subjects'
              }
              icon="library-outline"
              onPress={() =>
                selectedSubject
                  ? router.push(`/subject/${selectedSubject.id}`)
                  : router.push('/subjects')
              }
              style={styles.fullButton}
            />
          </View>
        ) : (
          <>
            <TopicFrequencyChart topics={combinedVisiblePool} />

            <View style={styles.controlsGroup}>
              <View
                style={[
                  styles.searchBox,
                  CardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                <Ionicons
                  name="search-outline"
                  size={18}
                  color={colors.textSecondary}
                />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Search topics, modules, or keywords..."
                  placeholderTextColor={colors.textSecondary}
                  style={[styles.searchInput, { color: colors.text }]}
                  returnKeyType="search"
                />
                {searchQuery.length > 0 ? (
                  <Pressable
                    onPress={() => setSearchQuery('')}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search"
                  >
                    <Ionicons
                      name="close-circle"
                      size={18}
                      color={colors.textSecondary}
                    />
                  </Pressable>
                ) : null}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filtersRow}
              >
                {PRIORITY_FILTERS.map((filter) => {
                  const active = selectedFilter === filter;
                  return (
                    <Pressable
                      key={filter}
                      onPress={() => setSelectedFilter(filter)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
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
            </View>

            {!hasAnyFilteredResults ? (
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
                  name="search-outline"
                  size={28}
                  color={colors.textSecondary}
                />
                <Text style={[styles.stateTitle, { color: colors.text }]}>
                  No Matching Topics
                </Text>
                <Text
                  style={[styles.stateBody, { color: colors.textSecondary }]}
                >
                  Try clearing your search or switching back to the All filter.
                </Text>
                <PrimaryButton
                  label="Reset Filters"
                  variant="secondary"
                  onPress={handleResetFilters}
                  style={styles.fullButton}
                />
              </View>
            ) : usingLegacyFallback ? (
              <View style={styles.topicsList}>
                {filteredLegacyTopics.map((topic) => {
                  const rank =
                    combinedVisiblePool.findIndex((i) => i.id === topic.id) +
                    1;
                  return (
                    <TopicCard
                      key={topic.id}
                      rank={rank}
                      topic={topic}
                      onPressManage={(item) => setEditingTopic(item)}
                    />
                  );
                })}
              </View>
            ) : (
              <View style={styles.groupedSections}>
                {filteredBuckets.map((bucket) => (
                  <View key={bucket.subject.id} style={styles.subjectGroup}>
                    {effectiveSubjectFilter === 'ALL' ? (
                      <View style={styles.groupHeaderRow}>
                        <View
                          style={[
                            styles.groupCodePill,
                            { backgroundColor: colors.orange },
                          ]}
                        >
                          <Text style={styles.groupCodeText}>
                            {bucket.subject.shortCode}
                          </Text>
                        </View>
                        <Text
                          style={[styles.groupTitle, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {bucket.subject.name}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.topicsList}>
                      {bucket.topics.map((topic, idx) => (
                        <TopicCard
                          key={topic.id}
                          rank={idx + 1}
                          topic={topic}
                          onPressManage={(item) => setEditingTopic(item)}
                        />
                      ))}
                    </View>
                    {academicState?.subjectAiAnalyses?.[bucket.subject.id] ? (
                      <PrimaryButton
                        label={`View ${bucket.subject.shortCode} Full AI Report & Diagrams`}
                        icon="sparkles-outline"
                        variant="outline"
                        onPress={() =>
                          router.push({
                            pathname: '/analysis-results',
                            params: { subjectId: bucket.subject.id },
                          })
                        }
                      />
                    ) : null}
                  </View>
                ))}
              </View>
            )}

            <View
              style={[
                styles.ctaCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.lightOrange,
                },
              ]}
            >
              <Text style={[styles.ctaTitle, { color: colors.text }]}>
                Ready to schedule your revision?
              </Text>
              <Text
                style={[styles.ctaSubtitle, { color: colors.textSecondary }]}
              >
                Choose subjects and turn these repeated topics into a balanced
                daily revision plan.
              </Text>
              <PrimaryButton
                label="Create My Revision Plan"
                icon="calendar-outline"
                onPress={() => router.push('/plan-setup')}
              />
            </View>
          </>
        )}
      </ScrollView>

      <TopicDetailModal
        key={editingTopic?.id ?? 'topic_modal_closed'}
        visible={editingTopic !== null}
        topic={editingTopic}
        onClose={() => setEditingTopic(null)}
        onSave={handleSaveTopicEdit}
      />

      <ConfirmDialog
        visible={confirmFreshVisible}
        title="Run Fresh Topic Analysis?"
        message="You have manually edited one or more topics. Re-running fresh analysis will reset manual topic names, priorities, and custom keywords."
        confirmLabel="Run Fresh Analysis"
        destructive
        onConfirm={() => {
          setConfirmFreshVisible(false);
          executeFreshAnalysis();
        }}
        onCancel={() => setConfirmFreshVisible(false)}
      />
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
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  refreshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  refreshText: {
    fontSize: 11,
    fontWeight: '700',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
  },
  heroFocusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1,
    marginTop: 6,
  },
  heroTrophyBadge: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroFocusBody: {
    flex: 1,
    gap: 2,
  },
  heroFocusTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  heroFocusSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  subjectFilterRow: {
    gap: Spacing.sm,
  },
  subjectPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  subjectPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
  },
  statusBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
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
    marginBottom: Spacing.xs,
  },
  fullButton: {
    alignSelf: 'stretch',
  },
  controlsGroup: {
    gap: Spacing.md,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    minHeight: 46,
    gap: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 10,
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
  groupedSections: {
    gap: Spacing.lg,
  },
  subjectGroup: {
    gap: Spacing.md,
  },
  groupHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  groupCodePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.sm,
  },
  groupCodeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  groupTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
  },
  topicsList: {
    gap: Spacing.md,
  },
  ctaCard: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  ctaTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  ctaSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: Spacing.xs,
  },
});
