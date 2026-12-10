import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import {
  formatDisplayDate,
  formatDuration,
} from '@/services/planGeneratorService';
import { RevisionPlanDay, RevisionTaskType } from '@/types/planner';

interface PlanDayCardProps {
  day: RevisionPlanDay;
  isToday: boolean;
  isMissed: boolean;
  onToggleComplete: (dayId: string) => void;
  onEditTask: (day: RevisionPlanDay) => void;
}

export function PlanDayCard({
  day,
  isToday,
  isMissed,
  onToggleComplete,
  onEditTask,
}: PlanDayCardProps) {
  const { colors } = useAppTheme();

  const taskBadgeColors = (): { bg: string; text: string } => {
    switch (day.taskType as RevisionTaskType) {
      case 'Learn':
        return { bg: colors.lightOrangeSoft, text: colors.orange };
      case 'Revise':
        return { bg: colors.lightOrange, text: colors.lightOrangeText };
      case 'Solve PYQs':
        return { bg: colors.orange, text: '#FFFFFF' };
      case 'Practice weak areas':
        return { bg: colors.dangerSoft, text: colors.danger };
      case 'Mock test / final revision':
        return { bg: colors.text, text: colors.background };
    }
  };

  const badgeStyle = taskBadgeColors();

  return (
    <View
      style={[
        styles.card,
        CardShadow,
        {
          backgroundColor: isToday ? colors.todayCardBg : colors.card,
          borderColor: isToday
            ? colors.orange
            : isMissed
              ? colors.danger
              : day.completed
                ? colors.border
                : colors.borderWarm,
          borderWidth: isToday ? 2 : 1,
          opacity: day.completed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.dateGroup}>
          <View
            style={[
              styles.dayBadge,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.borderWarm,
              },
            ]}
          >
            <Text style={[styles.dayBadgeText, { color: colors.text }]}>
              Day {day.dayNumber}
            </Text>
          </View>
          {day.subjectShortCode ? (
            <View
              style={[styles.subjectBadge, { backgroundColor: colors.orange }]}
            >
              <Text style={styles.subjectBadgeText}>
                {day.subjectShortCode}
              </Text>
            </View>
          ) : null}
          <Text style={[styles.dateText, { color: colors.text }]}>
            {formatDisplayDate(day.date)}
          </Text>
          {isToday ? (
            <View
              style={[styles.todayBadge, { backgroundColor: colors.orange }]}
            >
              <Text style={styles.todayBadgeText}>Today</Text>
            </View>
          ) : null}
          {isMissed ? (
            <View
              style={[
                styles.todayBadge,
                { backgroundColor: colors.dangerSoft },
              ]}
            >
              <Text style={[styles.missedBadgeText, { color: colors.danger }]}>
                Missed
              </Text>
            </View>
          ) : null}
          {day.isBufferDay ? (
            <View
              style={[
                styles.todayBadge,
                { backgroundColor: colors.lightOrangeSoft },
              ]}
            >
              <Text style={[styles.missedBadgeText, { color: colors.orange }]}>
                Buffer
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.topActions}>
          <Pressable
            onPress={() => onEditTask(day)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Edit Day ${day.dayNumber} task`}
            style={[
              styles.editBtn,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.borderWarm,
              },
            ]}
          >
            <Ionicons name="create-outline" size={14} color={colors.text} />
          </Pressable>

          <Pressable
            onPress={() => onToggleComplete(day.id)}
            hitSlop={10}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: day.completed }}
            accessibilityLabel={`Mark Day ${day.dayNumber} as ${
              day.completed ? 'incomplete' : 'complete'
            }`}
            style={[
              styles.checkbox,
              {
                borderColor: colors.orange,
                backgroundColor: day.completed ? colors.orange : colors.card,
              },
            ]}
          >
            {day.completed ? (
              <Ionicons name="checkmark" size={16} color="#FFFFFF" />
            ) : null}
          </Pressable>
        </View>
      </View>

      <View style={styles.metaRow}>
        <View style={[styles.taskBadge, { backgroundColor: badgeStyle.bg }]}>
          <Text style={[styles.taskBadgeText, { color: badgeStyle.text }]}>
            {day.taskType}
          </Text>
        </View>

        <View
          style={[styles.durationPill, { backgroundColor: colors.inputBg }]}
        >
          <Ionicons
            name="time-outline"
            size={14}
            color={colors.textSecondary}
          />
          <Text style={[styles.durationText, { color: colors.textSecondary }]}>
            {formatDuration(day.estimatedMinutes)}
          </Text>
        </View>
      </View>

      <View style={[styles.topicsList, { borderTopColor: colors.borderWarm }]}>
        {day.topics.map((topicName, idx) => (
          <View key={`${day.id}_topic_${idx}`} style={styles.topicRow}>
            <View
              style={[
                styles.topicDot,
                {
                  backgroundColor: day.completed
                    ? colors.textSecondary
                    : colors.orange,
                },
              ]}
            />
            <Text
              style={[
                styles.topicText,
                {
                  color: day.completed ? colors.textSecondary : colors.text,
                  textDecorationLine: day.completed ? 'line-through' : 'none',
                },
              ]}
            >
              {topicName}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  dateGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  dayBadge: {
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  dayBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  subjectBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  subjectBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  dateText: {
    fontSize: 14,
    fontWeight: '700',
  },
  todayBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  todayBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  missedBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  editBtn: {
    width: 28,
    height: 28,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: Radius.sm,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  taskBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  taskBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  durationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  durationText: {
    fontSize: 12,
    fontWeight: '600',
  },
  topicsList: {
    gap: 6,
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
  },
  topicRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  topicDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 7,
  },
  topicText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
});
