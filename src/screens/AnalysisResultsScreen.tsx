import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/PrimaryButton';
import { PriorityBadge } from '@/components/PriorityBadge';
import { TopicFrequencyChart } from '@/components/TopicFrequencyChart';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { getInitializedAcademicState } from '@/services/subjectService';
import {
  PyqDocument,
  Subject,
  SubjectAiAnalysisResult,
} from '@/types/planner';

type ResultTab = 'topics' | 'repeats' | 'diagrams' | 'prep';

export function AnalysisResultsScreen() {
  const { subjectId } = useLocalSearchParams<{ subjectId: string }>();
  const router = useRouter();
  const { colors } = useAppTheme();

  const [subject, setSubject] = useState<Subject | null>(null);
  const [analysis, setAnalysis] = useState<SubjectAiAnalysisResult | null>(null);
  const [pyqDocs, setPyqDocs] = useState<PyqDocument[]>([]);
  const [activeTab, setActiveTab] = useState<ResultTab>('topics');
  const [loading, setLoading] = useState(true);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const state = await getInitializedAcademicState();
      const targetSubject =
        state.subjects.find((s) => s.id === subjectId) ?? null;
      setSubject(targetSubject);
      if (targetSubject) {
        setAnalysis(state.subjectAiAnalyses[targetSubject.id] ?? null);
        setPyqDocs(
          state.pyqDocs.filter((d) => d.subjectId === targetSubject.id)
        );
      }
    } finally {
      setLoading(false);
    }
  }, [subjectId]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleOpenOriginalPdf = async (paperId: string, pageNumber: number) => {
    setPdfNotice(null);
    const paper = pyqDocs.find((p) => p.id === paperId);
    if (!paper?.localFileUri) {
      setPdfNotice(
        `Original PDF file is unavailable locally (Reference: Page ${pageNumber}).`
      );
      return;
    }

    if (Platform.OS === 'web') {
      setPdfNotice(
        `Open ${paper.originalFileName || paper.paperTitle} (Page ${pageNumber}) from your device PDF viewer.`
      );
      return;
    }

    try {
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        setPdfNotice(
          `Saved locally at ${paper.originalFileName} (Page ${pageNumber}).`
        );
        return;
      }
      await Sharing.shareAsync(paper.localFileUri, {
        mimeType: 'application/pdf',
        dialogTitle: `Open ${paper.examYear || ''} ${paper.paperTitle} — Page ${pageNumber}`,
        UTI: 'com.adobe.pdf',
      });
    } catch {
      setPdfNotice(
        `Could not launch external PDF viewer for Page ${pageNumber}.`
      );
    }
  };

  const modeLabel =
    analysis?.analysisMode === 'pyq_only'
      ? 'PYQ Trend Analysis – Based on Previous-Year Papers Only'
      : analysis?.analysisMode === 'combined_syllabus_pyq'
        ? 'Combined Semester Syllabus + PYQs'
        : 'Subject Syllabus + PYQs';

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <View style={[styles.topBar, { borderBottomColor: colors.borderWarm }]}>
        <Pressable
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace({
                  pathname: '/subject/[id]',
                  params: { id: subject?.id ?? '' },
                })
          }
          style={[
            styles.backButton,
            { backgroundColor: colors.card, borderColor: colors.borderWarm },
          ]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={[styles.topTitle, { color: colors.text }]} numberOfLines={1}>
            {subject ? `${subject.shortCode} Analysis Results` : 'PYQ Analysis'}
          </Text>
          <Text style={[styles.topSub, { color: colors.textSecondary }]} numberOfLines={1}>
            {analysis
              ? analysis.provider === 'gemini'
                ? `Cloud AI Analysis${analysis.cached ? ' • Cached' : ''}`
                : 'Offline Local/Mock Analysis Fallback'
              : 'No saved analysis yet'}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.orange} />
        </View>
      ) : !subject || !analysis ? (
        <View style={styles.centered}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            No AI Analysis Available Yet
          </Text>
          <PrimaryButton
            label="Go Back to Subject"
            onPress={() => router.back()}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* A. Hero AI Insights Card */}
          <View
            style={[
              styles.heroInsightsCard,
              CardShadow,
              {
                backgroundColor: colors.lightOrangeSoft,
                borderColor: colors.lightOrange,
              },
            ]}
          >
            <View style={styles.heroInsightsTop}>
              <View
                style={[
                  styles.heroBotCircle,
                  { backgroundColor: colors.orange },
                ]}
              >
                <Ionicons name="sparkles" size={24} color="#FFFFFF" />
              </View>
              <View style={styles.heroInsightsCopy}>
                <Text style={[styles.heroInsightsTitle, { color: colors.text }]}>
                  AI Insights
                </Text>
                <Text
                  style={[
                    styles.heroInsightsSub,
                    { color: colors.textSecondary },
                  ]}
                >
                  Smart patterns for better preparation
                </Text>
              </View>
            </View>
            <View style={styles.summaryTop}>
              <Text
                style={[
                  styles.modePill,
                  {
                    color: colors.orange,
                    backgroundColor: colors.card,
                  },
                ]}
              >
                {modeLabel}
              </Text>
              <Text
                style={[
                  styles.modePill,
                  {
                    color: colors.text,
                    backgroundColor: colors.card,
                  },
                ]}
              >
                Years:{' '}
                {analysis.examYears.length > 0
                  ? analysis.examYears.join(', ')
                  : 'Unspecified'}
              </Text>
              {analysis.provider === 'local_fallback' ? (
                <Text
                  style={[
                    styles.modePill,
                    { color: colors.orangeDark, backgroundColor: colors.card },
                  ]}
                >
                  Offline Local Analysis
                </Text>
              ) : null}
            </View>
          </View>

          {/* Key Insights 4-Tile Grid */}
          <View style={styles.insightsWrap}>
            <Text style={[styles.sectionHeaderText, { color: colors.text }]}>
              Key Insights
            </Text>
            <View style={styles.insightsGrid}>
              <View
                style={[
                  styles.insightTile,
                  CardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                <View
                  style={[
                    styles.insightIconBox,
                    { backgroundColor: colors.lightOrangeSoft },
                  ]}
                >
                  <Ionicons name="star" size={16} color={colors.orange} />
                </View>
                <Text style={[styles.statVal, { color: colors.text }]}>
                  {analysis.topics.filter((t) => t.priority === 'High').length}
                </Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>
                  High Priority
                </Text>
              </View>

              <View
                style={[
                  styles.insightTile,
                  CardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                <View
                  style={[
                    styles.insightIconBox,
                    { backgroundColor: colors.successSoft },
                  ]}
                >
                  <Ionicons name="repeat" size={16} color={colors.success} />
                </View>
                <Text style={[styles.statVal, { color: colors.orange }]}>
                  {analysis.repeatedConceptsCount}
                </Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>
                  Repeated
                </Text>
              </View>

              <View
                style={[
                  styles.insightTile,
                  CardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                <View
                  style={[
                    styles.insightIconBox,
                    { backgroundColor: colors.lightOrangeSoft },
                  ]}
                >
                  <Ionicons name="images-outline" size={16} color={colors.orange} />
                </View>
                <Text style={[styles.statVal, { color: colors.text }]}>
                  {analysis.diagramQuestionsCount}
                </Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>
                  Diagrams
                </Text>
              </View>

              <View
                style={[
                  styles.insightTile,
                  CardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                <View
                  style={[
                    styles.insightIconBox,
                    { backgroundColor: colors.inputBg },
                  ]}
                >
                  <Ionicons name="document-text-outline" size={16} color={colors.text} />
                </View>
                <Text style={[styles.statVal, { color: colors.text }]}>
                  {analysis.totalQuestionsIdentified}
                </Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>
                  Questions
                </Text>
              </View>
            </View>
          </View>

          {analysis.topics[0] ? (
            <View
              style={[
                styles.topTopicHighlight,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <View style={styles.topTopicLeft}>
                <Ionicons name="trophy" size={18} color={colors.orange} />
                <View style={styles.topTopicTextCol}>
                  <Text
                    style={[
                      styles.topTopicLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Top Focus Topic • {analysis.topics[0].frequencyCount}x across PYQs
                  </Text>
                  <Text
                    style={[styles.topTopicName, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {analysis.topics[0].topicName}
                  </Text>
                </View>
              </View>
              <PriorityBadge priority={analysis.topics[0].priority} />
            </View>
          ) : null}

          {analysis.scannedVisualFallbackUsed ? (
            <Text style={[styles.metaLine, { color: colors.success }]}>
              Scanned page-image vision fallback analyzed all pages in order.
            </Text>
          ) : null}

          <Text style={[styles.disclaimer, { color: colors.textSecondary }]}>
            {analysis.suggestedPreparation.disclaimer}
          </Text>

          {pdfNotice ? (
            <View
              style={[
                styles.noticeBox,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Text style={[styles.metaLine, { color: colors.text }]}>
                {pdfNotice}
              </Text>
            </View>
          ) : null}

          {/* Section Switcher */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabRow}
          >
            {(
              [
                { id: 'topics', label: `Top Topics (${analysis.topics.length})` },
                {
                  id: 'repeats',
                  label: `Repeated (${analysis.exactRepeatedQuestions.length + analysis.conceptualRepetitions.length})`,
                },
                {
                  id: 'diagrams',
                  label: `Diagrams (${analysis.diagramQuestions.length})`,
                },
                { id: 'prep', label: 'Patterns & Prep' },
              ] as { id: ResultTab; label: string }[]
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => setActiveTab(tab.id)}
                  style={[
                    styles.tabChip,
                    {
                      backgroundColor: selected ? colors.orange : colors.card,
                      borderColor: selected ? colors.orange : colors.borderWarm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabText,
                      { color: selected ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* B. Top Repeated Topics */}
          {activeTab === 'topics' ? (
            <View style={styles.sectionStack}>
              {analysis.topics.length > 0 ? (
                <TopicFrequencyChart topics={analysis.topics.slice(0, 8)} />
              ) : null}
              {analysis.topics.slice(0, 10).map((topic, index) => (
                <View
                  key={topic.id}
                  style={[
                    styles.card,
                    CardShadow,
                    { backgroundColor: colors.card, borderColor: colors.borderWarm },
                  ]}
                >
                  <View style={styles.topicHead}>
                    <View style={styles.topicTitleCol}>
                      <Text style={[styles.topicRank, { color: colors.orange }]}>
                        #{index + 1} • {subject.shortCode} • {topic.moduleName}
                      </Text>
                      <Text style={[styles.topicTitle, { color: colors.text }]}>
                        {topic.topicName}
                      </Text>
                    </View>
                    <PriorityBadge priority={topic.priority} />
                  </View>

                  <View style={styles.topicMetaRow}>
                    <Text style={[styles.metaChip, { color: colors.text }]}>
                      Frequency: {topic.frequencyCount}
                    </Text>
                    <Text style={[styles.metaChip, { color: colors.textSecondary }]}>
                      Years:{' '}
                      {topic.appearedInYears.length > 0
                        ? topic.appearedInYears.join(', ')
                        : 'Current'}
                    </Text>
                    {topic.trendLabel ? (
                      <Text style={[styles.metaChip, { color: colors.orange }]}>
                        {topic.trendLabel}
                      </Text>
                    ) : null}
                  </View>

                  {topic.priorityReason ? (
                    <Text
                      style={[styles.reasonText, { color: colors.textSecondary }]}
                    >
                      Why {topic.priority}: {topic.priorityReason}
                    </Text>
                  ) : null}

                  {topic.pageReferences && topic.pageReferences.length > 0 ? (
                    <View style={styles.pageRefRow}>
                      {topic.pageReferences.slice(0, 4).map((ref, rIdx) => (
                        <Pressable
                          key={`${ref.paperId}_${ref.pageNumber}_${rIdx}`}
                          onPress={() =>
                            handleOpenOriginalPdf(ref.paperId, ref.pageNumber)
                          }
                          style={[
                            styles.pageBtn,
                            {
                              backgroundColor: colors.inputBg,
                              borderColor: colors.borderWarm,
                            },
                          ]}
                        >
                          <Ionicons
                            name="document-outline"
                            size={12}
                            color={colors.orange}
                          />
                          <Text style={[styles.pageBtnText, { color: colors.text }]}>
                            {ref.examYear} p.{ref.pageNumber}
                            {ref.questionNumber ? ` (${ref.questionNumber})` : ''}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}

          {/* C. Repeated Questions & Numerical Patterns */}
          {activeTab === 'repeats' ? (
            <View style={styles.sectionStack}>
              <Text style={[styles.subHeading, { color: colors.text }]}>
                Exact Repeated Questions
              </Text>
              {analysis.exactRepeatedQuestions.length === 0 ? (
                <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                  No near-identical exact repeats flagged across submitted papers.
                </Text>
              ) : (
                analysis.exactRepeatedQuestions.map((grp) => (
                  <View
                    key={grp.id}
                    style={[
                      styles.card,
                      { backgroundColor: colors.card, borderColor: colors.borderWarm },
                    ]}
                  >
                    <Text style={[styles.topicRank, { color: colors.orange }]}>
                      {grp.topicName}
                    </Text>
                    <Text style={[styles.questionMain, { color: colors.text }]}>
                      {grp.canonicalQuestion}
                    </Text>
                    <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                      {grp.explanation}
                    </Text>
                    {grp.occurrences.map((occ, oIdx) => (
                      <Pressable
                        key={oIdx}
                        onPress={() =>
                          handleOpenOriginalPdf(occ.paperId, occ.pageNumber)
                        }
                        style={styles.occRow}
                      >
                        <Text style={[styles.occText, { color: colors.orange }]}>
                          • {occ.examYear} • {occ.questionNumber} (p.
                          {occ.pageNumber}): {occ.questionExcerpt}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ))
              )}

              <Text style={[styles.subHeading, { color: colors.text }]}>
                Similar Conceptual Questions
              </Text>
              {analysis.conceptualRepetitions.length === 0 ? (
                <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                  No conceptual variations grouped yet.
                </Text>
              ) : (
                analysis.conceptualRepetitions.map((grp) => (
                  <View
                    key={grp.id}
                    style={[
                      styles.card,
                      { backgroundColor: colors.card, borderColor: colors.borderWarm },
                    ]}
                  >
                    <Text style={[styles.topicRank, { color: colors.orange }]}>
                      {grp.topicName}
                    </Text>
                    <Text style={[styles.questionMain, { color: colors.text }]}>
                      {grp.canonicalQuestion}
                    </Text>
                    <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                      {grp.explanation}
                    </Text>
                  </View>
                ))
              )}

              <Text style={[styles.subHeading, { color: colors.text }]}>
                Repeated Numerical Patterns
              </Text>
              {analysis.numericalPatterns.map((num) => (
                <View
                  key={num.id}
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.borderWarm },
                  ]}
                >
                  <Text style={[styles.topicRank, { color: colors.orange }]}>
                    {num.topicName}
                  </Text>
                  <Text style={[styles.questionMain, { color: colors.text }]}>
                    {num.patternTitle}
                  </Text>
                  <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                    Method / Formula: {num.formulaOrMethod}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* D. Diagram & Visual Analysis */}
          {activeTab === 'diagrams' ? (
            <View style={styles.sectionStack}>
              {analysis.diagramQuestions.length === 0 ? (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.borderWarm },
                  ]}
                >
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>
                    No Diagram Questions Flagged
                  </Text>
                  <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                    Upload scanned or hybrid engineering papers and analyze with
                    AI to inspect FBDs, electrical circuits, chemical structures,
                    and graphs visually.
                  </Text>
                </View>
              ) : (
                analysis.diagramQuestions.map((diag) => (
                  <View
                    key={diag.id}
                    style={[
                      styles.card,
                      CardShadow,
                      { backgroundColor: colors.card, borderColor: colors.borderWarm },
                    ]}
                  >
                    <View style={styles.topicHead}>
                      <Text style={[styles.topicRank, { color: colors.orange }]}>
                        {diag.visualType} • {diag.examYear} •{' '}
                        {diag.questionNumber}
                      </Text>
                      <Pressable
                        onPress={() =>
                          handleOpenOriginalPdf(diag.paperId, diag.pageNumber)
                        }
                        style={[
                          styles.pageBtn,
                          {
                            backgroundColor: colors.lightOrangeSoft,
                            borderColor: colors.orange,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.pageBtnText, { color: colors.orange }]}
                        >
                          Open Page {diag.pageNumber}
                        </Text>
                      </Pressable>
                    </View>
                    <Text style={[styles.questionMain, { color: colors.text }]}>
                      {diag.relatedTopic}
                    </Text>
                    <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                      {diag.diagramDescription}
                    </Text>
                  </View>
                ))
              )}
            </View>
          ) : null}

          {/* E & F. Patterns & Suggested Preparation */}
          {activeTab === 'prep' ? (
            <View style={styles.sectionStack}>
              {analysis.importantPatterns.map((grp, idx) => (
                <View
                  key={`${grp.category}_${idx}`}
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.borderWarm },
                  ]}
                >
                  <Text style={[styles.subHeading, { color: colors.orange }]}>
                    {grp.category}
                  </Text>
                  {grp.items.map((it, i) => (
                    <Text
                      key={i}
                      style={[styles.metaLine, { color: colors.text }]}
                    >
                      • {it.title} ({it.years.join(', ') || 'PYQ'})
                    </Text>
                  ))}
                </View>
              ))}

              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.card, borderColor: colors.borderWarm },
                ]}
              >
                <Text style={[styles.subHeading, { color: colors.text }]}>
                  Suggested Study Order
                </Text>
                <Text style={[styles.metaLine, { color: colors.text }]}>
                  Study First:{' '}
                  {analysis.suggestedPreparation.topicsToStudyFirst.join(', ') ||
                    'Review high-priority topics above'}
                </Text>
                {analysis.suggestedPreparation.diagramsToUnderstand.length > 0 ? (
                  <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                    Key Diagrams:{' '}
                    {analysis.suggestedPreparation.diagramsToUnderstand.join(
                      '; '
                    )}
                  </Text>
                ) : null}
                {analysis.suggestedPreparation.limitedEvidenceTopics.length >
                0 ? (
                  <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                    Limited Historical Evidence:{' '}
                    {analysis.suggestedPreparation.limitedEvidenceTopics.join(
                      ', '
                    )}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

          <PrimaryButton
            label="Create My Revision Plan"
            icon="calendar-outline"
            onPress={() => router.push('/plan-setup')}
          />
          <PrimaryButton
            label="Open in Topic Finder"
            variant="secondary"
            icon="albums-outline"
            onPress={() =>
              router.push({
                pathname: '/(tabs)/topics',
                params: { subjectId: subject.id },
              })
            }
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxl,
  },
  card: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  summaryTop: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  modePill: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  heroInsightsCard: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  heroInsightsTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  heroBotCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroInsightsCopy: {
    flex: 1,
    gap: 2,
  },
  heroInsightsTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  heroInsightsSub: {
    fontSize: 13,
    fontWeight: '500',
  },
  insightsWrap: {
    gap: Spacing.sm,
  },
  sectionHeaderText: {
    fontSize: 16,
    fontWeight: '800',
  },
  insightsGrid: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  insightTile: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: 1,
    paddingVertical: Spacing.sm,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 4,
  },
  insightIconBox: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTopicHighlight: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  topTopicLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  topTopicTextCol: {
    flex: 1,
    gap: 2,
  },
  topTopicLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  topTopicName: {
    fontSize: 14,
    fontWeight: '800',
  },
  statVal: { fontSize: 18, fontWeight: '800' },
  statLbl: { fontSize: 10, fontWeight: '700', textAlign: 'center' },
  metaLine: { fontSize: 12, lineHeight: 18 },
  disclaimer: { fontSize: 11, lineHeight: 16, fontStyle: 'italic' },
  noticeBox: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  tabRow: { gap: Spacing.sm, paddingVertical: 2 },
  tabChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  tabText: { fontSize: 12, fontWeight: '700' },
  sectionStack: { gap: Spacing.md },
  topicHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  topicTitleCol: { flex: 1, gap: 2 },
  topicRank: { fontSize: 11, fontWeight: '800' },
  topicTitle: { fontSize: 16, fontWeight: '800' },
  topicMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metaChip: { fontSize: 12, fontWeight: '600' },
  reasonText: { fontSize: 12, lineHeight: 17 },
  pageRefRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  pageBtnText: { fontSize: 11, fontWeight: '700' },
  subHeading: { fontSize: 15, fontWeight: '800' },
  questionMain: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  occRow: { paddingVertical: 2 },
  occText: { fontSize: 12, lineHeight: 17, fontWeight: '600' },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
