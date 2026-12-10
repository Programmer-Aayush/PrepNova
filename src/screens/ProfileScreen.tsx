import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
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
import { CardShadow, Radius, Spacing, ThemeMode } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { formatDisplayDate } from '@/services/planGeneratorService';
import { computeProgressSnapshot } from '@/services/progressService';
import { deleteSubjectPdfDirectory } from '@/services/pdfStorageService';
import { getInitializedAcademicState } from '@/services/subjectService';
import { clearAcademicState } from '@/storage/academicStorage';
import {
  clearStudyMaterials,
  loadStudyMaterials,
  setOnboardingCompleted,
} from '@/storage/materialsStorage';
import { clearRevisionPlan, loadRevisionPlan } from '@/storage/planStorage';
import {
  loadUserPreferences,
  resetUserProfilePreferences,
  updateStudentName,
} from '@/storage/preferencesStorage';
import { clearSavedTopics, loadSavedTopics } from '@/storage/topicsStorage';
import {
  AcademicStoreState,
  CURRENT_DATA_VERSION,
  RevisionPlan,
  StudyMaterials,
  TopicAnalysisItem,
  TopicAnalysisResult,
} from '@/types/planner';

const THEME_OPTIONS: {
  mode: ThemeMode;
  label: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    mode: 'light',
    label: 'Light Mode',
    subtitle: 'Warm off-white & orange',
    icon: 'sunny-outline',
  },
  {
    mode: 'dark',
    label: 'Dark Mode',
    subtitle: 'Low-glare charcoal theme',
    icon: 'moon-outline',
  },
  {
    mode: 'system',
    label: 'System Default',
    subtitle: 'Follows phone setting',
    icon: 'phone-portrait-outline',
  },
];

export function ProfileScreen() {
  const router = useRouter();
  const { colors, themeMode, resolvedScheme, setThemeMode } = useAppTheme();

  const [academicState, setAcademicState] = useState<AcademicStoreState | null>(
    null
  );
  const [materials, setMaterials] = useState<StudyMaterials | null>(null);
  const [topicsResult, setTopicsResult] = useState<TopicAnalysisResult | null>(
    null
  );
  const [plan, setPlan] = useState<RevisionPlan | null>(null);
  const [studentName, setStudentName] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [resetDialogVisible, setResetDialogVisible] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setStatusMessage(null);
      Promise.all([
        getInitializedAcademicState(),
        loadStudyMaterials(),
        loadSavedTopics(),
        loadRevisionPlan(),
        loadUserPreferences(),
      ]).then(([state, storedMaterials, storedTopics, storedPlan, prefs]) => {
        if (active) {
          setAcademicState(state);
          setMaterials(storedMaterials);
          setTopicsResult(storedTopics);
          setPlan(storedPlan);
          setStudentName(prefs.studentName);
          setNameInput(prefs.studentName);
        }
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const activeProfile =
    academicState?.profiles.find(
      (p) => p.id === academicState.activeProfileId
    ) ??
    academicState?.profiles[0] ??
    null;

  const activeSubjects =
    academicState && activeProfile
      ? academicState.subjects.filter(
          (s) => s.profileId === activeProfile.id && s.status === 'active'
        )
      : [];

  const subjectTopicsCombined: TopicAnalysisItem[] = [];
  if (academicState) {
    for (const subj of activeSubjects) {
      const res = academicState.subjectTopics[subj.id];
      if (res?.topics) {
        subjectTopicsCombined.push(...res.topics);
      }
    }
  }

  const effectiveTopicsResult: TopicAnalysisResult | null =
    subjectTopicsCombined.length > 0
      ? {
          version: CURRENT_DATA_VERSION,
          topics: subjectTopicsCombined,
          analyzedAt: new Date().toISOString(),
          totalPyqsAnalyzed: academicState?.pyqDocs.length ?? 0,
          providerName: 'Subject-Wise Analyzer',
        }
      : topicsResult;

  const totalPyqsCount =
    (academicState?.pyqDocs.length ?? 0) + (materials?.pyqs.length ?? 0);

  const snapshot = computeProgressSnapshot(
    materials,
    effectiveTopicsResult,
    plan
  );

  const handleSaveName = async () => {
    const saved = await updateStudentName(nameInput);
    setStudentName(saved.studentName);
    setNameInput(saved.studentName);
    setEditingName(false);
    setStatusMessage('Student name saved.');
  };

  const handleConfirmResetAll = async () => {
    setResetDialogVisible(false);
    if (academicState) {
      for (const subj of academicState.subjects) {
        deleteSubjectPdfDirectory(subj.id);
      }
    }
    await Promise.all([
      clearAcademicState(),
      clearStudyMaterials(),
      clearSavedTopics(),
      clearRevisionPlan(),
      resetUserProfilePreferences(true),
    ]);
    const refreshedState = await getInitializedAcademicState();
    setAcademicState(refreshedState);
    setMaterials(null);
    setTopicsResult(null);
    setPlan(null);
    setStudentName('');
    setNameInput('');
    setStatusMessage(
      'All study materials, PDFs, topics, and plans have been reset.'
    );
  };

  const handleOpenOnboarding = async () => {
    await setOnboardingCompleted(false);
    router.replace('/onboarding');
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['top']}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={[styles.eyebrow, { color: colors.orange }]}>
            STUDENT PROFILE
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>
            Profile & Settings
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Manage your study stats, appearance, and local data backups.
          </Text>
        </View>

        {statusMessage ? (
          <View
            style={[
              styles.statusBanner,
              { backgroundColor: colors.successSoft },
            ]}
          >
            <Ionicons
              name="checkmark-circle"
              size={18}
              color={colors.success}
            />
            <Text style={[styles.statusBannerText, { color: colors.success }]}>
              {statusMessage}
            </Text>
          </View>
        ) : null}

        {/* Student Overview Card */}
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
          <View style={styles.avatarRow}>
            <View
              style={[
                styles.avatar,
                { backgroundColor: colors.lightOrangeSoft },
              ]}
            >
              <Ionicons name="person-outline" size={26} color={colors.orange} />
            </View>
            <View style={styles.avatarInfo}>
              <Text style={[styles.profileTitle, { color: colors.text }]}>
                {studentName || 'Student'}
              </Text>
              <Text
                style={[styles.profileSubtitle, { color: colors.textSecondary }]}
              >
                {plan
                  ? `Exam: ${formatDisplayDate(plan.setup.examDate)}`
                  : 'No exam date scheduled yet'}
              </Text>
            </View>
            <Pressable
              onPress={() => setEditingName((prev) => !prev)}
              style={[
                styles.smallPill,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Text style={[styles.smallPillText, { color: colors.text }]}>
                {editingName ? 'Cancel' : studentName ? 'Edit Name' : 'Add Name'}
              </Text>
            </Pressable>
          </View>

          {editingName ? (
            <View style={styles.nameEditRow}>
              <TextInput
                value={nameInput}
                onChangeText={setNameInput}
                placeholder="Enter your name (optional)"
                placeholderTextColor={colors.textSecondary}
                style={[
                  styles.nameInput,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
                returnKeyType="done"
                onSubmitEditing={handleSaveName}
              />
              <Pressable
                onPress={handleSaveName}
                style={[
                  styles.saveNameBtn,
                  { backgroundColor: colors.orange },
                ]}
              >
                <Text style={styles.saveNameText}>Save</Text>
              </Pressable>
            </View>
          ) : null}

          <View
            style={[styles.divider, { backgroundColor: colors.borderWarm }]}
          />

          <View style={styles.statusRow}>
            <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>
              Course & Semester
            </Text>
            <Text style={[styles.statusValue, { color: colors.text }]}>
              {activeProfile
                ? `${activeProfile.courseName} (${activeProfile.semester})`
                : 'Not set'}
            </Text>
          </View>

          <View style={styles.statusRow}>
            <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>
              Active Subjects
            </Text>
            <Text style={[styles.statusValue, { color: colors.text }]}>
              {activeSubjects.length}
            </Text>
          </View>

          <View style={styles.statusRow}>
            <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>
              Exam Date
            </Text>
            <Text style={[styles.statusValue, { color: colors.text }]}>
              {plan ? formatDisplayDate(plan.setup.examDate) : 'Not set'}
            </Text>
          </View>

          <View style={styles.statusRow}>
            <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>
              PYQ Papers Added
            </Text>
            <Text style={[styles.statusValue, { color: colors.text }]}>
              {totalPyqsCount}
            </Text>
          </View>

          <View style={styles.statusRow}>
            <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>
              Topics Identified
            </Text>
            <Text style={[styles.statusValue, { color: colors.text }]}>
              {snapshot.totalTopics} ({snapshot.highPriorityTopics} High)
            </Text>
          </View>

          <View style={styles.statusRow}>
            <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>
              Revision Plan Progress
            </Text>
            <Text style={[styles.statusValue, { color: colors.orange }]}>
              {snapshot.hasPlan ? `${snapshot.completionPercent}%` : 'No plan'}
            </Text>
          </View>

          <View style={styles.statusRow}>
            <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>
              Study Preferences
            </Text>
            <Text style={[styles.statusValue, { color: colors.text }]}>
              {plan
                ? plan.setup.dailyHours === 4
                  ? '4+ hrs/day'
                  : `${plan.setup.dailyHours} hr${
                      plan.setup.dailyHours === 1 ? '' : 's'
                    }/day`
                : 'Not configured'}
            </Text>
          </View>
        </View>

        {/* Appearance Section */}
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
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Appearance
            </Text>
            <Text style={[styles.themeHint, { color: colors.textSecondary }]}>
              Active: {resolvedScheme === 'dark' ? 'Dark' : 'Light'}
            </Text>
          </View>

          <View style={styles.themeList}>
            {THEME_OPTIONS.map((option) => {
              const selected = themeMode === option.mode;
              return (
                <Pressable
                  key={option.mode}
                  onPress={() => setThemeMode(option.mode)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[
                    styles.themeOption,
                    {
                      backgroundColor: selected
                        ? colors.lightOrangeSoft
                        : colors.inputBg,
                      borderColor: selected ? colors.orange : colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons
                    name={option.icon}
                    size={20}
                    color={selected ? colors.orange : colors.textSecondary}
                  />
                  <View style={styles.themeOptionText}>
                    <Text
                      style={[styles.themeLabel, { color: colors.text }]}
                    >
                      {option.label}
                    </Text>
                    <Text
                      style={[
                        styles.themeSublabel,
                        { color: colors.textSecondary },
                      ]}
                    >
                      {option.subtitle}
                    </Text>
                  </View>
                  <Ionicons
                    name={
                      selected ? 'radio-button-on' : 'radio-button-off'
                    }
                    size={20}
                    color={selected ? colors.orange : colors.textSecondary}
                  />
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Quick Management Actions */}
        <View style={styles.actions}>
          <PrimaryButton
            label="My Subjects & PDF Materials"
            icon="library-outline"
            onPress={() => router.push('/subjects')}
          />
          <PrimaryButton
            label="Academic Profile & Semester"
            icon="school-outline"
            variant="secondary"
            onPress={() => router.push('/academic-setup')}
          />
          <PrimaryButton
            label={plan ? 'Edit Study Preferences' : 'Set Up Revision Plan'}
            icon="options-outline"
            variant="secondary"
            onPress={() => router.push('/plan-setup')}
          />
          <PrimaryButton
            label="Data Export, Backup & Restore"
            icon="cloud-download-outline"
            variant="secondary"
            onPress={() => router.push('/data-management')}
          />
          <PrimaryButton
            label="View Welcome Screen"
            icon="sparkles-outline"
            variant="outline"
            onPress={handleOpenOnboarding}
          />
          <PrimaryButton
            label="Reset App Data"
            icon="trash-outline"
            variant="danger"
            onPress={() => setResetDialogVisible(true)}
          />
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={resetDialogVisible}
        title="Reset All App Data?"
        message="This will permanently delete your saved syllabus, PYQ papers, topic edits, revision plan, and student name. Your theme preference will be preserved."
        confirmLabel="Reset Data"
        destructive
        onConfirm={handleConfirmResetAll}
        onCancel={() => setResetDialogVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  header: {
    gap: 4,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  statusBannerText: {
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
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInfo: {
    flex: 1,
    gap: 2,
  },
  profileTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  profileSubtitle: {
    fontSize: 13,
  },
  smallPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  smallPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  nameEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  nameInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    height: 42,
    fontSize: 14,
  },
  saveNameBtn: {
    paddingHorizontal: Spacing.lg,
    height: 42,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveNameText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  divider: {
    height: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  statusLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  statusValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  themeHint: {
    fontSize: 12,
    fontWeight: '600',
  },
  themeList: {
    gap: Spacing.sm,
  },
  themeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  themeOptionText: {
    flex: 1,
    gap: 2,
  },
  themeLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  themeSublabel: {
    fontSize: 12,
  },
  actions: {
    gap: Spacing.md,
  },
});
