import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';

interface AiConsentModalProps {
  visible: boolean;
  subjectLabel: string;
  paperCount: number;
  hasSyllabusContext: boolean;
  onAcceptGemini: () => void;
  onUseLocalFallback: () => void;
  onCancel: () => void;
}

export function AiConsentModal({
  visible,
  subjectLabel,
  paperCount,
  hasSyllabusContext,
  onAcceptGemini,
  onUseLocalFallback,
  onCancel,
}: AiConsentModalProps) {
  const { colors } = useAppTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={[styles.backdrop, { backgroundColor: colors.modalOverlay }]}>
        <View
          style={[
            styles.card,
            CardShadow,
            { backgroundColor: colors.card, borderColor: colors.borderWarm },
          ]}
        >
          <View style={styles.headerRow}>
            <View
              style={[
                styles.iconWrap,
                { backgroundColor: colors.lightOrangeSoft },
              ]}
            >
              <Ionicons name="shield-checkmark" size={22} color={colors.orange} />
            </View>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.title, { color: colors.text }]}>
                Cloud AI Processing Notice
              </Text>
              <Text style={[styles.sub, { color: colors.textSecondary }]}>
                Cloud AI Processing • {subjectLabel}
              </Text>
            </View>
          </View>

          <ScrollView
            style={styles.scrollBody}
            showsVerticalScrollIndicator={false}
          >
            <View
              style={[
                styles.infoBox,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Text style={[styles.bulletTitle, { color: colors.text }]}>
                What will be sent ({paperCount} PYQ paper
                {paperCount === 1 ? '' : 's'}
                {hasSyllabusContext ? ' + syllabus' : ', PYQ-only'}):
              </Text>
              <Text style={[styles.bulletText, { color: colors.textSecondary }]}>
                • Uploaded PDFs/text are sent over the internet to your
                configured backend server for AI document and diagram analysis.
              </Text>
              <Text style={[styles.bulletText, { color: colors.textSecondary }]}>
                • Your original PDFs always stay saved locally on this device,
                and temporary remote copies are deleted right after processing.
              </Text>
            </View>

            <View
              style={[
                styles.warningBox,
                {
                  backgroundColor: colors.lightOrangeSoft,
                  borderColor: colors.orange,
                },
              ]}
            >
              <Text style={[styles.bulletTitle, { color: colors.text }]}>
                Cloud AI Terms & Usage Limits:
              </Text>
              <Text style={[styles.bulletText, { color: colors.textSecondary }]}>
                • Content submitted under the free cloud tier may be used by
                the AI provider to improve its models and services.
              </Text>
              <Text style={[styles.bulletText, { color: colors.textSecondary }]}>
                • Do NOT upload confidential, personal, or sensitive files.
                Because this uses a shared free-tier quota, daily usage limits
                apply and analysis availability is not unlimited.
              </Text>
            </View>
          </ScrollView>

          <View style={styles.actions}>
            <PrimaryButton
              label="I Consent — Analyze PYQs with AI"
              icon="sparkles-outline"
              onPress={onAcceptGemini}
            />
            <PrimaryButton
              label="Use Offline Local Analysis Instead"
              variant="secondary"
              icon="hardware-chip-outline"
              onPress={onUseLocalFallback}
            />
            <Pressable
              onPress={onCancel}
              accessibilityRole="button"
              style={[
                styles.cancelBtn,
                { borderColor: colors.borderWarm },
              ]}
            >
              <Text style={[styles.cancelText, { color: colors.textSecondary }]}>
                Cancel
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  card: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
    maxHeight: '88%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
  },
  sub: {
    fontSize: 12,
    fontWeight: '600',
  },
  scrollBody: {
    maxHeight: 280,
  },
  infoBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 6,
    marginBottom: Spacing.sm,
  },
  warningBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 6,
  },
  bulletTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  bulletText: {
    fontSize: 12,
    lineHeight: 18,
  },
  actions: {
    gap: Spacing.sm,
  },
  cancelBtn: {
    paddingVertical: 11,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
