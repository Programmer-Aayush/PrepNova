import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { PyqFieldError, PyqPaper } from '@/types/planner';

interface PyqCardProps {
  index: number;
  paper: PyqPaper;
  error?: PyqFieldError;
  onChangeTitle: (id: string, title: string) => void;
  onChangeContent: (id: string, content: string) => void;
  onDelete: (id: string) => void;
}

export function PyqCard({
  index,
  paper,
  error,
  onChangeTitle,
  onChangeContent,
  onDelete,
}: PyqCardProps) {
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
      <View style={styles.headerRow}>
        <View
          style={[styles.badge, { backgroundColor: colors.lightOrangeSoft }]}
        >
          <Text style={[styles.badgeText, { color: colors.orange }]}>
            PYQ #{index + 1}
          </Text>
        </View>

        <Pressable
          onPress={() => onDelete(paper.id)}
          accessibilityRole="button"
          accessibilityLabel={`Delete PYQ ${index + 1}`}
          hitSlop={8}
          style={({ pressed }) => [
            styles.deleteButton,
            { backgroundColor: colors.dangerSoft },
            pressed && styles.deleteButtonPressed,
          ]}
        >
          <Ionicons name="trash-outline" size={16} color={colors.danger} />
          <Text style={[styles.deleteText, { color: colors.danger }]}>
            Delete
          </Text>
        </Pressable>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: colors.text }]}>
          Year / Paper Title
        </Text>
        <TextInput
          value={paper.title}
          onChangeText={(text) => onChangeTitle(paper.id, text)}
          placeholder="e.g., 2024 End-Semester Exam"
          placeholderTextColor={colors.textSecondary}
          style={[
            styles.input,
            {
              backgroundColor: colors.inputBg,
              borderColor: error?.title ? colors.danger : colors.border,
              color: colors.text,
            },
          ]}
          returnKeyType="next"
        />
        {error?.title ? (
          <Text style={[styles.errorText, { color: colors.danger }]}>
            {error.title}
          </Text>
        ) : null}
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: colors.text }]}>
          Question Paper Text
        </Text>
        <TextInput
          value={paper.content}
          onChangeText={(text) => onChangeContent(paper.id, text)}
          placeholder="Paste questions from this previous year paper..."
          placeholderTextColor={colors.textSecondary}
          multiline
          textAlignVertical="top"
          style={[
            styles.input,
            styles.multilineInput,
            {
              backgroundColor: colors.inputBg,
              borderColor: error?.content ? colors.danger : colors.border,
              color: colors.text,
            },
          ]}
        />
        {error?.content ? (
          <Text style={[styles.errorText, { color: colors.danger }]}>
            {error.content}
          </Text>
        ) : null}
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
  badge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  deleteButtonPressed: {
    opacity: 0.75,
  },
  deleteText: {
    fontSize: 13,
    fontWeight: '600',
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 116,
    lineHeight: 20,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
  },
});
