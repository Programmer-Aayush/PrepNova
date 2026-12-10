import { StyleSheet, Text, View } from 'react-native';

import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { TopicAnalysisItem, TopicPriority } from '@/types/planner';

interface TopicFrequencyChartProps {
  topics: TopicAnalysisItem[];
}

export function TopicFrequencyChart({ topics }: TopicFrequencyChartProps) {
  const { colors } = useAppTheme();
  const chartTopics = topics.slice(0, 6);
  const maxFrequency = Math.max(
    1,
    ...chartTopics.map((topic) => topic.frequencyCount)
  );

  if (chartTopics.length === 0) {
    return null;
  }

  const barColorFor = (priority: TopicPriority): string => {
    if (priority === 'High') {
      return colors.orangeDark;
    }
    if (priority === 'Medium') {
      return colors.orange;
    }
    return colors.textSecondary;
  };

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
        <Text style={[styles.title, { color: colors.text }]}>
          Frequency Overview
        </Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          Top {chartTopics.length} topics
        </Text>
      </View>

      <View style={styles.rows}>
        {chartTopics.map((topic) => {
          const ratio = topic.frequencyCount / maxFrequency;
          const widthPercent =
            topic.frequencyCount > 0
              ? Math.max(12, Math.round(ratio * 100))
              : 4;

          return (
            <View key={topic.id} style={styles.row}>
              <View style={styles.labelRow}>
                <Text
                  style={[styles.topicLabel, { color: colors.text }]}
                  numberOfLines={1}
                >
                  {topic.topicName}
                </Text>
                <Text style={[styles.countLabel, { color: colors.orange }]}>
                  {topic.frequencyCount}x
                </Text>
              </View>
              <View style={[styles.track, { backgroundColor: colors.inputBg }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${widthPercent}%`,
                      backgroundColor: barColorFor(topic.priority),
                    },
                  ]}
                />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  caption: {
    fontSize: 12,
    fontWeight: '600',
  },
  rows: {
    gap: Spacing.md,
  },
  row: {
    gap: 5,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  topicLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  countLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  track: {
    height: 10,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: Radius.pill,
  },
});
