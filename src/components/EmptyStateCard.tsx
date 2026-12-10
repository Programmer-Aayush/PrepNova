import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';

interface EmptyStateCardProps {
  onAddPress: () => void;
}

export function EmptyStateCard({ onAddPress }: EmptyStateCardProps) {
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
        style={[
          styles.iconCircle,
          { backgroundColor: colors.lightOrangeSoft },
        ]}
      >
        <Ionicons name="document-text-outline" size={32} color={colors.orange} />
      </View>

      <Text style={[styles.title, { color: colors.text }]}>
        Start Your Revision Setup
      </Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>
        Add your course syllabus and at least 2 previous year question papers to
        keep everything organized in one place.
      </Text>

      <View
        style={[styles.checklist, { backgroundColor: colors.inputBg }]}
      >
        <View style={styles.checkRow}>
          <Ionicons name="checkmark-circle" size={18} color={colors.orange} />
          <Text style={[styles.checkText, { color: colors.text }]}>
            Paste your unit-wise syllabus
          </Text>
        </View>
        <View style={styles.checkRow}>
          <Ionicons name="checkmark-circle" size={18} color={colors.orange} />
          <Text style={[styles.checkText, { color: colors.text }]}>
            Add 2 or more past question papers
          </Text>
        </View>
      </View>

      <PrimaryButton
        label="Add Syllabus & PYQs"
        icon="add-circle-outline"
        onPress={onAddPress}
        style={styles.button}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    borderWidth: 1,
    alignItems: 'center',
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: Spacing.lg,
  },
  checklist: {
    alignSelf: 'stretch',
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  checkText: {
    fontSize: 13,
    fontWeight: '500',
  },
  button: {
    alignSelf: 'stretch',
  },
});
