import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';

interface PlaceholderFeatureCardProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  badgeText?: string;
}

export function PlaceholderFeatureCard({
  icon,
  title,
  description,
  badgeText = 'Coming Soon',
}: PlaceholderFeatureCardProps) {
  const { colors } = useAppTheme();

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
      <View
        style={[styles.iconBox, { backgroundColor: colors.lightOrangeSoft }]}
      >
        <Ionicons name={icon} size={22} color={colors.orange} />
      </View>

      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          <View style={[styles.pill, { backgroundColor: colors.lightOrange }]}>
            <Text style={[styles.pillText, { color: colors.lightOrangeText }]}>
              {badgeText}
            </Text>
          </View>
        </View>
        <Text style={[styles.description, { color: colors.textSecondary }]}>
          {description}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  description: {
    fontSize: 13,
    lineHeight: 19,
  },
});
