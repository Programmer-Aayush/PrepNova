import { StyleSheet, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { TopicPriority } from '@/types/planner';

interface PriorityBadgeProps {
  priority: TopicPriority;
}

export function PriorityBadge({ priority }: PriorityBadgeProps) {
  const { colors } = useAppTheme();

  const backgroundColor =
    priority === 'High'
      ? colors.orangeDark
      : priority === 'Medium'
        ? colors.lightOrange
        : colors.border;

  const textColor =
    priority === 'High'
      ? '#FFFFFF'
      : priority === 'Medium'
        ? colors.lightOrangeText
        : colors.textSecondary;

  return (
    <View style={[styles.badge, { backgroundColor }]}>
      <Text style={[styles.text, { color: textColor }]}>{priority}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  text: {
    fontSize: 12,
    fontWeight: '700',
  },
});
