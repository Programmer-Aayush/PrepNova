import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import {
  BackupValidationResult,
  exportAppData,
  ExportKind,
  pickAndValidateBackupFile,
  restoreFromBackupPayload,
  validateBackupJson,
} from '@/services/backupService';

export function DataManagementScreen() {
  const router = useRouter();
  const { colors, setThemeMode } = useAppTheme();

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pendingRestore, setPendingRestore] =
    useState<BackupValidationResult | null>(null);

  const handleExport = async (kind: ExportKind, label: string) => {
    setBusyAction(kind);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await exportAppData(kind);
      const verb =
        result.method === 'downloaded'
          ? 'downloaded'
          : result.method === 'shared'
            ? 'exported via share sheet'
            : 'saved locally';
      const pdfSuffix =
        typeof result.pdfCount === 'number'
          ? ` including ${result.pdfCount} PDF file(s)`
          : '';
      setStatusMessage(`${label} ${verb} (${result.filename})${pdfSuffix}.`);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : `Could not export ${label.toLowerCase()}.`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickBackupFile = async () => {
    setBusyAction('pick');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await pickAndValidateBackupFile();
      if (result.canceled || !result.validation) {
        return;
      }

      if (!result.validation.valid) {
        setErrorMessage(
          result.validation.error ?? 'Selected backup file is invalid.'
        );
        return;
      }

      setPendingRestore(result.validation);
    } catch {
      setErrorMessage(
        'Could not read the selected file. Your existing app data was not modified.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleValidatePastedBackup = () => {
    setErrorMessage(null);
    setStatusMessage(null);
    const result = validateBackupJson(pasteText);
    if (!result.valid) {
      setErrorMessage(
        result.error ?? 'Backup JSON is invalid. Existing data was not touched.'
      );
      return;
    }
    setPendingRestore(result);
  };

  const handleConfirmRestore = async () => {
    const payload = pendingRestore?.payload;
    const embeddedPdfs = pendingRestore?.embeddedPdfs;
    setPendingRestore(null);
    if (!payload) {
      return;
    }

    setBusyAction('restore');
    try {
      await restoreFromBackupPayload(payload, embeddedPdfs);
      await setThemeMode(payload.preferences.themeMode);
      setPasteText('');
      setShowPasteBox(false);
      setStatusMessage(
        'Backup restored successfully! Your subjects, PDFs, topics, and revision plan are updated.'
      );
    } catch {
      setErrorMessage(
        'Failed to restore backup into storage. Please try again.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/profile');
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <View
        style={[styles.topBar, { borderBottomColor: colors.borderWarm }]}
      >
        <Pressable
          onPress={handleGoBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={8}
          style={[
            styles.backButton,
            {
              backgroundColor: colors.card,
              borderColor: colors.borderWarm,
            },
          ]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={[styles.topBarTitle, { color: colors.text }]}>
          Data Export & Backup
        </Text>
        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {errorMessage ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor: colors.dangerSoft,
                borderColor: colors.danger,
              },
            ]}
          >
            <Ionicons name="alert-circle" size={18} color={colors.danger} />
            <Text style={[styles.bannerText, { color: colors.danger }]}>
              {errorMessage}
            </Text>
          </View>
        ) : null}

        {statusMessage ? (
          <View
            style={[
              styles.banner,
              {
                backgroundColor: colors.successSoft,
                borderColor: colors.success,
              },
            ]}
          >
            <Ionicons
              name="checkmark-circle"
              size={18}
              color={colors.success}
            />
            <Text style={[styles.bannerText, { color: colors.success }]}>
              {statusMessage}
            </Text>
          </View>
        ) : null}

        {/* Export Individual Sections */}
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
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            Export Study Data
          </Text>
          <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
            Export individual sections as readable text or structured JSON files.
          </Text>

          <View style={styles.buttonStack}>
            <PrimaryButton
              label="Export Syllabus (.txt)"
              icon="document-text-outline"
              variant="secondary"
              loading={busyAction === 'syllabus'}
              onPress={() => handleExport('syllabus', 'Syllabus')}
            />
            <PrimaryButton
              label="Export All PYQ Papers (.txt)"
              icon="documents-outline"
              variant="secondary"
              loading={busyAction === 'pyqs'}
              onPress={() => handleExport('pyqs', 'PYQ papers')}
            />
            <PrimaryButton
              label="Export Topic Analysis (.json)"
              icon="analytics-outline"
              variant="secondary"
              loading={busyAction === 'topics'}
              onPress={() => handleExport('topics', 'Topic analysis')}
            />
            <PrimaryButton
              label="Export Revision Plan (.json)"
              icon="calendar-outline"
              variant="secondary"
              loading={busyAction === 'plan'}
              onPress={() => handleExport('plan', 'Revision plan')}
            />
          </View>
        </View>

        {/* Full JSON Backup & Restore */}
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
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            Full App Backup & Restore
          </Text>
          <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
            Create a versioned JSON backup of your entire workspace or restore a
            previous backup safely.
          </Text>

          <View style={styles.buttonStack}>
            <PrimaryButton
              label="Export Backup Package (.pyqbackup + PDFs)"
              icon="archive-outline"
              loading={busyAction === 'full_package'}
              onPress={() =>
                handleExport('full_package', 'Multi-file backup package')
              }
            />
            <PrimaryButton
              label="Export Metadata Backup (.json)"
              icon="cloud-upload-outline"
              variant="secondary"
              loading={busyAction === 'full_backup'}
              onPress={() => handleExport('full_backup', 'JSON backup')}
            />
            <PrimaryButton
              label="Restore from Backup (.pyqbackup / .json)"
              icon="folder-open-outline"
              variant="outline"
              loading={busyAction === 'pick' || busyAction === 'restore'}
              onPress={handlePickBackupFile}
            />
            <Pressable
              onPress={() => setShowPasteBox((prev) => !prev)}
              style={styles.togglePasteBtn}
            >
              <Text style={[styles.togglePasteText, { color: colors.orange }]}>
                {showPasteBox
                  ? 'Hide Paste Backup JSON'
                  : 'Or paste backup JSON manually'}
              </Text>
            </Pressable>
          </View>

          {showPasteBox ? (
            <View style={styles.pasteSection}>
              <TextInput
                value={pasteText}
                onChangeText={setPasteText}
                placeholder='Paste complete JSON backup here...'
                placeholderTextColor={colors.textSecondary}
                multiline
                textAlignVertical="top"
                style={[
                  styles.pasteInput,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
              <PrimaryButton
                label="Validate & Restore JSON"
                icon="checkmark-circle-outline"
                onPress={handleValidatePastedBackup}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={pendingRestore !== null && pendingRestore.valid}
        title="Restore Backup Data?"
        message={
          pendingRestore?.summary
            ? `This will replace your current app data with the backup containing ${pendingRestore.summary.subjectCount} subject(s), ${pendingRestore.summary.pyqCount} PYQ paper(s), ${pendingRestore.summary.pdfFilesCount} PDF file(s), ${pendingRestore.summary.topicCount} topic(s), and ${pendingRestore.summary.planDaysCount} scheduled plan day(s).`
            : 'Replace your current app data with this backup?'
        }
        confirmLabel="Restore Backup"
        destructive
        onConfirm={handleConfirmRestore}
        onCancel={() => setPendingRestore(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  topBarTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  topBarSpacer: {
    width: 36,
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  cardSubtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  buttonStack: {
    gap: Spacing.sm,
  },
  togglePasteBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  togglePasteText: {
    fontSize: 13,
    fontWeight: '700',
  },
  pasteSection: {
    gap: Spacing.sm,
  },
  pasteInput: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    minHeight: 120,
    fontSize: 12,
  },
});
