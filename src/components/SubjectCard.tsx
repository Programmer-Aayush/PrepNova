import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { Subject, SubjectMaterialStatus } from '@/types/planner';

interface SubjectCardProps {
  subject: Subject;
  hasSyllabus: boolean;
  pyqCount: number;
  topicCount: number;
  statusLabel: SubjectMaterialStatus;
  onOpen: (subject: Subject) => void;
  onEdit: (subject: Subject) => void;
  onToggleArchive: (subject: Subject) => void;
  onDelete: (subject: Subject) => void;
}

export function SubjectCard({
  subject,
  hasSyllabus,
  pyqCount,
  topicCount,
  statusLabel,
  onOpen,
  onEdit,
  onToggleArchive,
  onDelete,
}: SubjectCardProps) {
  const { colors } = useAppTheme();

  const statusColors = (): { bg: string; fg: string } => {
    switch (statusLabel) {
      case 'Analysis Completed':
      case 'All Materials Ready':
        return { bg: colors.successSoft, fg: colors.success };
      case 'Syllabus Uploaded':
      case 'PYQs Uploaded':
        return { bg: colors.lightOrangeSoft, fg: colors.orange };
      default:
        return { bg: colors.inputBg, fg: colors.textSecondary };
    }
  };

  const badge = statusColors();

  return (
    <Pressable
      onPress={() => onOpen(subject)}
      accessibilityRole="button"
      accessibilityLabel={`Open ${subject.shortCode} ${subject.name}`}
      style={({ pressed }) => [
        styles.card,
        CardShadow,
        {
          backgroundColor: colors.card,
          borderColor: colors.borderWarm,
          opacity: subject.status === 'archived' ? 0.78 : pressed ? 0.92 : 1,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View
          style={[styles.codeBadge, { backgroundColor: colors.orange }]}
        >
          <Text style={styles.codeText}>{subject.shortCode}</Text>
        </View>

        <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
          <Text style={[styles.statusText, { color: badge.fg }]}>
            {statusLabel}
          </Text>
        </View>
      </View>

      <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
        {subject.name}
      </Text>

      <Text style={[styles.semesterText, { color: colors.textSecondary }]}>
        {subject.academicYear} • {subject.semester}
      </Text>

      <View style={[styles.statsRow, { borderTopColor: colors.borderWarm }]}>
        <View style={styles.statItem}>
          <Ionicons
            name={hasSyllabus ? 'document-text' : 'document-text-outline'}
            size={14}
            color={hasSyllabus ? colors.success : colors.textSecondary}
          />
          <Text style={[styles.statText, { color: colors.textSecondary }]}>
            {hasSyllabus ? 'Syllabus ready' : 'No syllabus'}
          </Text>
        </View>

        <View style={styles.statItem}>
          <Ionicons
            name="documents-outline"
            size={14}
            color={pyqCount > 0 ? colors.orange : colors.textSecondary}
          />
          <Text style={[styles.statText, { color: colors.textSecondary }]}>
            {pyqCount} PYQ{pyqCount === 1 ? '' : 's'}
          </Text>
        </View>

        <View style={styles.statItem}>
          <Ionicons
            name="layers-outline"
            size={14}
            color={topicCount > 0 ? colors.orange : colors.textSecondary}
          />
          <Text style={[styles.statText, { color: colors.textSecondary }]}>
            {topicCount} topic{topicCount === 1 ? '' : 's'}
          </Text>
        </View>
      </View>

      <View style={styles.actionsRow}>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onEdit(subject);
          }}
          hitSlop={6}
          style={[
            styles.iconBtn,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.borderWarm,
            },
          ]}
        >
          <Ionicons name="create-outline" size={14} color={colors.text} />
          <Text style={[styles.iconBtnText, { color: colors.text }]}>Edit</Text>
        </Pressable>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onToggleArchive(subject);
          }}
          hitSlop={6}
          style={[
            styles.iconBtn,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.borderWarm,
            },
          ]}
        >
          <Ionicons
            name={
              subject.status === 'archived'
                ? 'arrow-undo-outline'
                : 'archive-outline'
            }
            size={14}
            color={colors.textSecondary}
          />
          <Text style={[styles.iconBtnText, { color: colors.textSecondary }]}>
            {subject.status === 'archived' ? 'Restore' : 'Archive'}
          </Text>
        </Pressable>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onDelete(subject);
          }}
          hitSlop={6}
          style={[
            styles.iconBtn,
            {
              backgroundColor: colors.dangerSoft,
              borderColor: colors.dangerSoft,
            },
          ]}
        >
          <Ionicons name="trash-outline" size={14} color={colors.danger} />
        </Pressable>

        <View style={styles.openChevron}>
          <Text style={[styles.openText, { color: colors.orange }]}>Open</Text>
          <Ionicons name="chevron-forward" size={15} color={colors.orange} />
        </View>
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
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  codeBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.md,
  },
  codeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    marginTop: 2,
  },
  semesterText: {
    fontSize: 12,
    fontWeight: '500',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statText: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: 2,
  },
  iconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  iconBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  openChevron: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
  },
  openText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
