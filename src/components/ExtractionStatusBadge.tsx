import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import {
  EXTRACTION_STATUS_LABELS,
  ExtractionStatus,
} from '@/types/planner';

interface ExtractionStatusBadgeProps {
  status: ExtractionStatus;
}

export function ExtractionStatusBadge({ status }: ExtractionStatusBadgeProps) {
  const { colors } = useAppTheme();

  let bg = colors.inputBg;
  let fg = colors.textSecondary;
  let icon: keyof typeof Ionicons.glyphMap = 'document-text-outline';

  switch (status) {
    case 'extraction_completed':
      bg = colors.successSoft;
      fg = colors.success;
      icon = 'checkmark-circle';
      break;
    case 'extracting_text':
    case 'ocr_processing':
    case 'pdf_selected':
      bg = colors.lightOrangeSoft;
      fg = colors.orange;
      icon = 'sync-outline';
      break;
    case 'needs_manual_review':
      bg = colors.lightOrange;
      fg = colors.lightOrangeText;
      icon = 'eye-outline';
      break;
    case 'extraction_failed':
      bg = colors.dangerSoft;
      fg = colors.danger;
      icon = 'alert-circle';
      break;
    case 'manual_entry':
      bg = colors.inputBg;
      fg = colors.textSecondary;
      icon = 'create-outline';
      break;
  }

  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={13} color={fg} />
      <Text style={[styles.text, { color: fg }]}>
        {EXTRACTION_STATUS_LABELS[status]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
  },
});
