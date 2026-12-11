import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ExtractionStatusBadge } from '@/components/ExtractionStatusBadge';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { formatFileSize } from '@/services/pdfPickerService';
import { PyqDocument } from '@/types/planner';

interface SubjectPyqCardProps {
  index: number;
  paper: PyqDocument;
  busy?: boolean;
  progressMessage?: string | null;
  onChangeYear: (id: string, examYear: string) => void;
  onChangeTitle: (id: string, title: string) => void;
  onChangeText: (id: string, text: string) => void;
  onUploadOrReplacePdf: (paper: PyqDocument) => void;
  onRetryExtraction: (paper: PyqDocument) => void;
  onSavePaper: (paper: PyqDocument) => void;
  onDelete: (paper: PyqDocument) => void;
}

export function SubjectPyqCard({
  index,
  paper,
  busy = false,
  progressMessage,
  onChangeYear,
  onChangeTitle,
  onChangeText,
  onUploadOrReplacePdf,
  onRetryExtraction,
  onSavePaper,
  onDelete,
}: SubjectPyqCardProps) {
  const { colors } = useAppTheme();
  const hasPdf = Boolean(paper.originalFileName || paper.localFileUri);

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
        <View style={styles.headerLeft}>
          <View
            style={[styles.badge, { backgroundColor: colors.lightOrangeSoft }]}
          >
            <Text style={[styles.badgeText, { color: colors.orange }]}>
              PYQ #{index + 1}
            </Text>
          </View>
          <ExtractionStatusBadge status={paper.extractionStatus} />
        </View>

        <Pressable
          onPress={() => onDelete(paper)}
          accessibilityRole="button"
          accessibilityLabel={`Delete PYQ ${index + 1}`}
          hitSlop={8}
          style={[styles.deleteBtn, { backgroundColor: colors.dangerSoft }]}
        >
          <Ionicons name="trash-outline" size={15} color={colors.danger} />
        </Pressable>
      </View>

      <View style={styles.metaInputsRow}>
        <View style={styles.yearField}>
          <Text style={[styles.label, { color: colors.text }]}>Exam Year</Text>
          <TextInput
            value={paper.examYear}
            onChangeText={(val) => onChangeYear(paper.id, val)}
            placeholder="2025"
            placeholderTextColor={colors.textSecondary}
            keyboardType="number-pad"
            maxLength={4}
            style={[
              styles.input,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
          />
        </View>

        <View style={styles.titleField}>
          <Text style={[styles.label, { color: colors.text }]}>
            Paper Title
          </Text>
          <TextInput
            value={paper.paperTitle}
            onChangeText={(val) => onChangeTitle(paper.id, val)}
            placeholder="End Semester Examination"
            placeholderTextColor={colors.textSecondary}
            style={[
              styles.input,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
          />
        </View>
      </View>

      {/* PDF Attachment Info & Controls */}
      <View
        style={[
          styles.pdfBox,
          {
            backgroundColor: colors.inputBg,
            borderColor: colors.borderWarm,
          },
        ]}
      >
        {hasPdf ? (
          <View style={styles.pdfInfoRow}>
            <Ionicons name="document-attach" size={18} color={colors.orange} />
            <View style={styles.pdfMetaText}>
              <Text
                style={[styles.pdfFileName, { color: colors.text }]}
                numberOfLines={1}
              >
                {paper.originalFileName || 'Attached PDF'}
              </Text>
              <Text style={[styles.pdfSub, { color: colors.textSecondary }]}>
                {formatFileSize(paper.fileSize)}
                {paper.pageCount ? ` • ${paper.pageCount} page(s)` : ''}
                {paper.pdfClassification && paper.pdfClassification !== 'manual'
                  ? ` • ${paper.pdfClassification.charAt(0).toUpperCase() + paper.pdfClassification.slice(1)} PDF`
                  : ''}
              </Text>
            </View>
          </View>
        ) : (
          <Text style={[styles.noPdfText, { color: colors.textSecondary }]}>
            No PDF attached yet. Upload a PYQ PDF or paste questions below.
          </Text>
        )}

        {busy ? (
          <View style={styles.progressRow}>
            <ActivityIndicator size="small" color={colors.orange} />
            <Text style={[styles.progressText, { color: colors.orange }]}>
              {progressMessage || 'Processing PDF...'}
            </Text>
          </View>
        ) : null}

        {paper.extractionMessage ? (
          <Text
            style={[styles.extractionHint, { color: colors.textSecondary }]}
          >
            {paper.extractionMessage}
          </Text>
        ) : null}

        <View style={styles.pdfActionsRow}>
          <Pressable
            onPress={() => onUploadOrReplacePdf(paper)}
            disabled={busy}
            style={[
              styles.pdfActionBtn,
              { backgroundColor: colors.lightOrange },
            ]}
          >
            <Ionicons
              name="cloud-upload-outline"
              size={15}
              color={colors.lightOrangeText}
            />
            <Text
              style={[
                styles.pdfActionText,
                { color: colors.lightOrangeText },
              ]}
            >
              {hasPdf ? 'Replace PDF' : 'Upload PYQ PDF'}
            </Text>
          </Pressable>

          {paper.localFileUri ? (
            <Pressable
              onPress={() => onRetryExtraction(paper)}
              disabled={busy}
              style={[
                styles.pdfActionBtn,
                {
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Ionicons name="refresh-outline" size={14} color={colors.text} />
              <Text style={[styles.pdfActionText, { color: colors.text }]}>
                Retry
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: colors.text }]}>
          {paper.pdfClassification === 'scanned'
            ? 'Optional Manual Text / Notes (Scanned PDF will be read by AI Vision)'
            : 'Extracted / Manual Question Paper Text'}
        </Text>
        <TextInput
          value={paper.extractedText}
          onChangeText={(val) => onChangeText(paper.id, val)}
          placeholder={
            paper.pdfClassification === 'scanned'
              ? 'Scanned PDF is ready for AI visual reading — typing is optional.'
              : 'Extracted PDF questions appear here for review, or paste questions manually...'
          }
          placeholderTextColor={colors.textSecondary}
          multiline
          textAlignVertical="top"
          style={[
            styles.input,
            styles.multilineInput,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
        />
      </View>

      <Pressable
        onPress={() => onSavePaper(paper)}
        disabled={busy}
        style={[styles.saveBtn, { backgroundColor: colors.orange }]}
      >
        <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
        <Text style={styles.saveBtnText}>Save PYQ Paper</Text>
      </Pressable>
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
    gap: Spacing.sm,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deleteBtn: {
    width: 30,
    height: 30,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaInputsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  yearField: {
    width: 92,
    gap: 5,
  },
  titleField: {
    flex: 1,
    gap: 5,
  },
  fieldGroup: {
    gap: 5,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 120,
    lineHeight: 20,
  },
  pdfBox: {
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  pdfInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  pdfMetaText: {
    flex: 1,
    gap: 2,
  },
  pdfFileName: {
    fontSize: 13,
    fontWeight: '700',
  },
  pdfSub: {
    fontSize: 12,
  },
  noPdfText: {
    fontSize: 12,
    lineHeight: 17,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '700',
  },
  extractionHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  pdfActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  pdfActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.md,
  },
  pdfActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: Radius.md,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
