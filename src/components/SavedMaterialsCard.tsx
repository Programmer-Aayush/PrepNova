import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { StudyMaterials } from '@/types/planner';

interface SavedMaterialsCardProps {
  materials: StudyMaterials;
  onEditPress: () => void;
}

export function SavedMaterialsCard({
  materials,
  onEditPress,
}: SavedMaterialsCardProps) {
  const { colors } = useAppTheme();

  const syllabusLines = materials.syllabus
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const formattedDate = new Date(materials.updatedAt).toLocaleDateString(
    undefined,
    {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }
  );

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
      <View style={styles.topRow}>
        <View
          style={[styles.statusBadge, { backgroundColor: colors.successSoft }]}
        >
          <Ionicons name="checkmark-circle" size={16} color={colors.success} />
          <Text style={[styles.statusText, { color: colors.success }]}>
            Materials Saved Locally
          </Text>
        </View>
        <Text style={[styles.dateText, { color: colors.textSecondary }]}>
          Updated {formattedDate}
        </Text>
      </View>

      <Text style={[styles.heading, { color: colors.text }]}>
        Your Study Inputs
      </Text>

      <View style={styles.statsRow}>
        <View
          style={[
            styles.statBox,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.borderWarm,
            },
          ]}
        >
          <Text style={[styles.statValue, { color: colors.orange }]}>
            {materials.pyqs.length}
          </Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
            PYQ Papers
          </Text>
        </View>
        <View
          style={[
            styles.statBox,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.borderWarm,
            },
          ]}
        >
          <Text style={[styles.statValue, { color: colors.orange }]}>
            {syllabusLines.length}
          </Text>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
            Syllabus Lines
          </Text>
        </View>
      </View>

      <View style={[styles.previewBox, { backgroundColor: colors.inputBg }]}>
        <Text style={[styles.previewLabel, { color: colors.text }]}>
          Syllabus Preview
        </Text>
        <Text
          style={[styles.previewText, { color: colors.textSecondary }]}
          numberOfLines={3}
        >
          {materials.syllabus}
        </Text>
      </View>

      <View style={styles.papersWrap}>
        {materials.pyqs.map((paper) => (
          <View
            key={paper.id}
            style={[
              styles.paperPill,
              { backgroundColor: colors.lightOrangeSoft },
            ]}
          >
            <Ionicons
              name="document-outline"
              size={14}
              color={colors.orange}
            />
            <Text
              style={[styles.paperPillText, { color: colors.text }]}
              numberOfLines={1}
            >
              {paper.title}
            </Text>
          </View>
        ))}
      </View>

      <PrimaryButton
        label="Edit Syllabus & PYQs"
        icon="create-outline"
        variant="secondary"
        onPress={onEditPress}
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
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  dateText: {
    fontSize: 12,
  },
  heading: {
    fontSize: 19,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  statBox: {
    flex: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 12,
    marginTop: 2,
    fontWeight: '500',
  },
  previewBox: {
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 4,
  },
  previewLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  previewText: {
    fontSize: 13,
    lineHeight: 19,
  },
  papersWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  paperPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    maxWidth: '100%',
  },
  paperPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
