import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PriorityBadge } from '@/components/PriorityBadge';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { TopicAnalysisItem } from '@/types/planner';

interface TopicCardProps {
  rank: number;
  topic: TopicAnalysisItem;
  onPressManage: (topic: TopicAnalysisItem) => void;
}

export function TopicCard({ rank, topic, onPressManage }: TopicCardProps) {
  const { colors } = useAppTheme();

  const frequencyText =
    topic.frequencyCount === 1
      ? 'Appeared 1 time'
      : `Appeared ${topic.frequencyCount} times`;

  const questionCount = topic.matchedQuestions?.length ?? 0;

  return (
    <Pressable
      onPress={() => onPressManage(topic)}
      accessibilityRole="button"
      accessibilityLabel={`Inspect or edit ${topic.topicName}`}
      style={({ pressed }) => [
        styles.card,
        CardShadow,
        {
          backgroundColor: colors.card,
          borderColor: colors.borderWarm,
        },
        pressed && styles.cardPressed,
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.rankGroup}>
          <View
            style={[
              styles.rankPill,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.borderWarm,
              },
            ]}
          >
            <Text style={[styles.rankText, { color: colors.text }]}>
              #{rank}
            </Text>
          </View>
          {topic.subjectShortCode ? (
            <View
              style={[
                styles.subjectPill,
                { backgroundColor: colors.orange },
              ]}
            >
              <Text style={styles.subjectPillText}>
                {topic.subjectShortCode}
              </Text>
            </View>
          ) : null}
          {topic.isManuallyEdited ? (
            <View
              style={[
                styles.editedPill,
                { backgroundColor: colors.lightOrangeSoft },
              ]}
            >
              <Text style={[styles.editedText, { color: colors.orange }]}>
                Edited
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.rightTop}>
          <PriorityBadge priority={topic.priority} />
          <View
            style={[
              styles.editIconBtn,
              { backgroundColor: colors.inputBg, borderColor: colors.borderWarm },
            ]}
          >
            <Ionicons name="create-outline" size={14} color={colors.text} />
          </View>
        </View>
      </View>

      <Text style={[styles.topicName, { color: colors.text }]}>
        {topic.topicName}
      </Text>

      <View style={styles.moduleRow}>
        <Ionicons
          name="book-outline"
          size={14}
          color={colors.textSecondary}
        />
        <Text
          style={[styles.moduleText, { color: colors.textSecondary }]}
          numberOfLines={1}
        >
          {topic.moduleName}
        </Text>
      </View>

      <View style={[styles.metaRow, { borderTopColor: colors.borderWarm }]}>
        <View
          style={[
            styles.frequencyPill,
            { backgroundColor: colors.lightOrangeSoft },
          ]}
        >
          <Ionicons name="repeat-outline" size={14} color={colors.orange} />
          <Text style={[styles.frequencyText, { color: colors.orange }]}>
            {frequencyText}
          </Text>
        </View>

        <View style={styles.yearsRow}>
          {topic.appearedInYears.length > 0 ? (
            topic.appearedInYears.map((year) => (
              <View
                key={year}
                style={[
                  styles.yearChip,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.lightOrange,
                  },
                ]}
              >
                <Text style={[styles.yearText, { color: colors.text }]}>
                  {year}
                </Text>
              </View>
            ))
          ) : (
            <Text style={[styles.noYearsText, { color: colors.textSecondary }]}>
              Not in saved PYQs
            </Text>
          )}
        </View>
      </View>

      <View style={styles.footerRow}>
        <Text style={[styles.questionsHint, { color: colors.textSecondary }]}>
          {questionCount > 0
            ? `${questionCount} matched question${questionCount === 1 ? '' : 's'} • Tap to inspect or edit`
            : 'Tap to edit priority or add keywords'}
        </Text>
        <Ionicons
          name="chevron-forward"
          size={15}
          color={colors.textSecondary}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  cardPressed: {
    opacity: 0.9,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  rankGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  rightTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  rankPill: {
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  rankText: {
    fontSize: 12,
    fontWeight: '700',
  },
  subjectPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  subjectPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  editedPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  editedText: {
    fontSize: 11,
    fontWeight: '700',
  },
  editIconBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicName: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  moduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  moduleText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
  },
  frequencyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  frequencyText: {
    fontSize: 12,
    fontWeight: '700',
  },
  yearsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  yearChip: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.sm,
  },
  yearText: {
    fontSize: 12,
    fontWeight: '600',
  },
  noYearsText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  questionsHint: {
    fontSize: 12,
    fontWeight: '500',
  },
});
