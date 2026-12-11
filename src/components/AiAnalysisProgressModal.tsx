import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';

const PIPELINE_STEPS = [
  'Preparing PDFs',
  'Extracting text & layout',
  'Analyzing scanned pages & diagrams',
  'Identifying questions & topics',
  'Finding repeated patterns & priorities',
  'Preparing revision insights',
];

interface AiAnalysisProgressModalProps {
  visible: boolean;
  subjectLabel: string;
  activeStageIndex: number;
  stageMessage: string;
  errorMessage?: string | null;
  canOfferLocalFallback?: boolean;
  onCancel: () => void;
  onFallbackLocal?: () => void;
  onRetry?: () => void;
}

export function AiAnalysisProgressModal({
  visible,
  subjectLabel,
  activeStageIndex,
  stageMessage,
  errorMessage,
  canOfferLocalFallback,
  onCancel,
  onFallbackLocal,
  onRetry,
}: AiAnalysisProgressModalProps) {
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
            {errorMessage ? (
              <Ionicons name="alert-circle" size={26} color={colors.danger} />
            ) : (
              <ActivityIndicator size="small" color={colors.orange} />
            )}
            <View style={styles.titleWrap}>
              <Text style={[styles.title, { color: colors.text }]}>
                {errorMessage
                  ? 'AI Analysis Could Not Complete'
                  : `Analyzing ${subjectLabel}`}
              </Text>
              <Text style={[styles.sub, { color: colors.textSecondary }]}>
                {errorMessage ? 'Review options below' : stageMessage}
              </Text>
            </View>
          </View>

          {errorMessage ? (
            <View
              style={[
                styles.errorBox,
                {
                  backgroundColor: colors.dangerSoft,
                  borderColor: colors.danger,
                },
              ]}
            >
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {errorMessage}
              </Text>
            </View>
          ) : (
            <View style={styles.stepsList}>
              {PIPELINE_STEPS.map((label, idx) => {
                const done = idx < activeStageIndex;
                const active = idx === activeStageIndex;
                return (
                  <View key={label} style={styles.stepRow}>
                    <Ionicons
                      name={
                        done
                          ? 'checkmark-circle'
                          : active
                            ? 'ellipse'
                            : 'ellipse-outline'
                      }
                      size={16}
                      color={
                        done || active ? colors.orange : colors.textSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.stepText,
                        {
                          color:
                            done || active ? colors.text : colors.textSecondary,
                          fontWeight: active ? '700' : '500',
                        },
                      ]}
                    >
                      {label}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}

          {errorMessage ? (
            <View style={styles.actions}>
              {canOfferLocalFallback && onFallbackLocal ? (
                <PrimaryButton
                  label="Run Offline Local Analysis Instead"
                  icon="hardware-chip-outline"
                  onPress={onFallbackLocal}
                />
              ) : null}
              {onRetry ? (
                <PrimaryButton
                  label="Retry AI Analysis"
                  variant="secondary"
                  icon="refresh-outline"
                  onPress={onRetry}
                />
              ) : null}
              <Pressable
                onPress={onCancel}
                style={[styles.cancelBtn, { borderColor: colors.borderWarm }]}
              >
                <Text
                  style={[styles.cancelText, { color: colors.textSecondary }]}
                >
                  Close
                </Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={onCancel}
              style={[styles.cancelBtn, { borderColor: colors.borderWarm }]}
            >
              <Text style={[styles.cancelText, { color: colors.textSecondary }]}>
                Cancel Analysis
              </Text>
            </Pressable>
          )}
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
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  titleWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  sub: {
    fontSize: 12,
    lineHeight: 17,
  },
  stepsList: {
    gap: 8,
    paddingVertical: Spacing.xs,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepText: {
    fontSize: 13,
  },
  errorBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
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
    fontSize: 13,
    fontWeight: '700',
  },
});
