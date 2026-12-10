import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { ProgressSnapshot } from '@/types/planner';

interface ProgressDashboardProps {
  snapshot: ProgressSnapshot;
  hasMaterials: boolean;
  onSetupPlanPress: () => void;
  onViewPlanPress: () => void;
}

export function ProgressDashboard({
  snapshot,
  hasMaterials,
  onSetupPlanPress,
  onViewPlanPress,
}: ProgressDashboardProps) {
  const { colors } = useAppTheme();

  if (!snapshot.hasPlan) {
    return (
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
        <View style={styles.emptyHeader}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: colors.lightOrangeSoft },
            ]}
          >
            <Ionicons
              name="stats-chart-outline"
              size={22}
              color={colors.orange}
            />
          </View>
          <View style={styles.emptyHeaderText}>
            <Text style={[styles.title, { color: colors.text }]}>
              Progress Dashboard
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {hasMaterials
                ? 'Generate your revision plan to start tracking tasks, topics, and study hours.'
                : 'Add your syllabus and PYQs first, then create a revision plan to track progress.'}
            </Text>
          </View>
        </View>

        {snapshot.totalTopics > 0 ? (
          <View style={styles.topicSummaryRow}>
            <View
              style={[
                styles.miniStat,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Text style={[styles.miniValue, { color: colors.orange }]}>
                {snapshot.totalTopics}
              </Text>
              <Text
                style={[styles.miniLabel, { color: colors.textSecondary }]}
              >
                Topics Found
              </Text>
            </View>
            <View
              style={[
                styles.miniStat,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Text style={[styles.miniValue, { color: colors.orange }]}>
                {snapshot.highPriorityTopics}
              </Text>
              <Text
                style={[styles.miniLabel, { color: colors.textSecondary }]}
              >
                High Priority
              </Text>
            </View>
          </View>
        ) : null}

        {hasMaterials ? (
          <PrimaryButton
            label="Create My Revision Plan"
            icon="calendar-outline"
            variant="secondary"
            onPress={onSetupPlanPress}
          />
        ) : null}
      </View>
    );
  }

  return (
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
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.title, { color: colors.text }]}>
            Progress Dashboard
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {snapshot.totalStudyHoursCompleted} of{' '}
            {snapshot.totalStudyHoursPlanned} hrs studied
          </Text>
        </View>
        <View
          style={[styles.percentPill, { backgroundColor: colors.lightOrange }]}
        >
          <Text style={[styles.percentText, { color: colors.lightOrangeText }]}>
            {snapshot.completionPercent}%
          </Text>
        </View>
      </View>

      <View style={[styles.progressTrack, { backgroundColor: colors.inputBg }]}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${snapshot.completionPercent}%`,
              backgroundColor: colors.orange,
            },
          ]}
        />
      </View>

      {/* Task Counts */}
      <View style={styles.metricsGrid}>
        <View
          style={[
            styles.metricBox,
            { backgroundColor: colors.inputBg, borderColor: colors.borderWarm },
          ]}
        >
          <Text style={[styles.metricValue, { color: colors.success }]}>
            {snapshot.completedTasks}
          </Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Completed
          </Text>
        </View>

        <View
          style={[
            styles.metricBox,
            { backgroundColor: colors.inputBg, borderColor: colors.borderWarm },
          ]}
        >
          <Text style={[styles.metricValue, { color: colors.orange }]}>
            {snapshot.pendingTasks}
          </Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Pending
          </Text>
        </View>

        <View
          style={[
            styles.metricBox,
            { backgroundColor: colors.inputBg, borderColor: colors.borderWarm },
          ]}
        >
          <Text
            style={[
              styles.metricValue,
              {
                color:
                  snapshot.missedTasks > 0 ? colors.danger : colors.textSecondary,
              },
            ]}
          >
            {snapshot.missedTasks}
          </Text>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Missed
          </Text>
        </View>
      </View>

      {/* Topic Coverage */}
      <View
        style={[
          styles.topicCoverageCard,
          { backgroundColor: colors.inputBg, borderColor: colors.borderWarm },
        ]}
      >
        <View style={styles.coverageItem}>
          <Text style={[styles.coverageNum, { color: colors.text }]}>
            {snapshot.totalTopics}
          </Text>
          <Text
            style={[styles.coverageLabel, { color: colors.textSecondary }]}
          >
            Total Topics
          </Text>
        </View>
        <View style={styles.coverageItem}>
          <Text style={[styles.coverageNum, { color: colors.success }]}>
            {snapshot.completedTopics}
          </Text>
          <Text
            style={[styles.coverageLabel, { color: colors.textSecondary }]}
          >
            Covered
          </Text>
        </View>
        <View style={styles.coverageItem}>
          <Text style={[styles.coverageNum, { color: colors.orange }]}>
            {snapshot.remainingTopics}
          </Text>
          <Text
            style={[styles.coverageLabel, { color: colors.textSecondary }]}
          >
            Remaining
          </Text>
        </View>
        <View style={styles.coverageItem}>
          <Text style={[styles.coverageNum, { color: colors.orangeDark }]}>
            {snapshot.highPriorityTopics}
          </Text>
          <Text
            style={[styles.coverageLabel, { color: colors.textSecondary }]}
          >
            High Priority
          </Text>
        </View>
      </View>

      {/* Study Progress Over Time */}
      {snapshot.recentProgressBars.length > 0 ? (
        <View style={styles.timelineSection}>
          <Text style={[styles.timelineTitle, { color: colors.text }]}>
            Study Progress Over Time
          </Text>
          <View style={styles.timelineRow}>
            {snapshot.recentProgressBars.map((bar) => (
              <View key={bar.label} style={styles.barCol}>
                <View
                  style={[
                    styles.barTrack,
                    { backgroundColor: colors.inputBg },
                  ]}
                >
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: bar.completed ? '100%' : '35%',
                        backgroundColor: bar.completed
                          ? colors.success
                          : bar.missed
                            ? colors.danger
                            : colors.lightOrange,
                      },
                    ]}
                  />
                </View>
                <Text
                  style={[styles.barLabel, { color: colors.textSecondary }]}
                >
                  {bar.label}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <PrimaryButton
        label="Open Revision Plan"
        icon="calendar-outline"
        variant="secondary"
        onPress={onViewPlanPress}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  emptyHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  emptyHeaderText: {
    flex: 1,
    gap: 4,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  percentPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  percentText: {
    fontSize: 14,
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
  topicSummaryRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  miniStat: {
    flex: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
  },
  miniValue: {
    fontSize: 20,
    fontWeight: '800',
  },
  miniLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  metricBox: {
    flex: 1,
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    borderWidth: 1,
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 20,
    fontWeight: '800',
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  topicCoverageCard: {
    flexDirection: 'row',
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    justifyContent: 'space-between',
  },
  coverageItem: {
    alignItems: 'center',
    flex: 1,
  },
  coverageNum: {
    fontSize: 16,
    fontWeight: '800',
  },
  coverageLabel: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
    textAlign: 'center',
  },
  timelineSection: {
    gap: Spacing.sm,
  },
  timelineTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.xs,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  barTrack: {
    width: '100%',
    maxWidth: 28,
    height: 44,
    borderRadius: Radius.sm,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: Radius.sm,
  },
  barLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
});
