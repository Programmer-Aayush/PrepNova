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
import {
  isLikelyGeminiApiKey,
  testGeminiBackendConnection,
} from '@/services/geminiBackendService';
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
  updateAiPreferences,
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
  shortLabel: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    mode: 'light',
    label: 'Light Mode',
    shortLabel: 'Light',
    icon: 'sunny-outline',
  },
  {
    mode: 'dark',
    label: 'Dark Mode',
    shortLabel: 'Dark',
    icon: 'moon-outline',
  },
  {
    mode: 'system',
    label: 'System Default',
    shortLabel: 'System',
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
  const [backendUrlInput, setBackendUrlInput] = useState(
    'http://localhost:8787'
  );
  const [clientTokenInput, setClientTokenInput] = useState('');
  const [aiConsentAccepted, setAiConsentAccepted] = useState(false);
  const [backendTestMsg, setBackendTestMsg] = useState<string | null>(null);
  const [testingBackend, setTestingBackend] = useState(false);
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
          setBackendUrlInput(prefs.aiBackendUrl ?? 'http://localhost:8787');
          setClientTokenInput(prefs.aiClientToken ?? '');
          setAiConsentAccepted(Boolean(prefs.aiConsentAccepted));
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
        <View style={styles.topHeaderRow}>
          <View style={styles.header}>
            <Text style={[styles.eyebrow, { color: colors.orange }]}>
              PREPNOVA PROFILE
            </Text>
            <Text style={[styles.title, { color: colors.text }]}>
              My Profile
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/data-management')}
            style={[
              styles.headerGearBtn,
              {
                backgroundColor: colors.card,
                borderColor: colors.borderWarm,
              },
            ]}
            accessibilityLabel="Data backup and settings"
          >
            <Ionicons name="settings-outline" size={20} color={colors.orange} />
          </Pressable>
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

        {/* Student Profile Hero Card */}
        <View
          style={[
            styles.profileHeroOuter,
            CardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.borderWarm,
            },
          ]}
        >
          <View
            style={[
              styles.profileHeroBanner,
              { backgroundColor: colors.lightOrangeSoft },
            ]}
          >
            <View
              style={[
                styles.heroAvatarCircle,
                { backgroundColor: colors.orange },
              ]}
            >
              {studentName ? (
                <Text style={styles.heroAvatarInitial}>
                  {studentName.trim().charAt(0).toUpperCase()}
                </Text>
              ) : (
                <Ionicons name="school" size={30} color="#FFFFFF" />
              )}
            </View>

            <View style={styles.heroBannerTextCol}>
              <View
                style={[
                  styles.studentBadgePill,
                  { backgroundColor: colors.orange },
                ]}
              >
                <Ionicons name="ribbon" size={12} color="#FFFFFF" />
                <Text style={styles.studentBadgeText}>Student</Text>
              </View>
              <Text style={[styles.mottoText, { color: colors.text }]}>
                &ldquo;Dream Big, Study Smart!&rdquo;
              </Text>
            </View>
          </View>

          <View style={styles.profileInfoBody}>
            <View style={styles.nameHeaderRow}>
              <View style={styles.avatarInfo}>
                <Text style={[styles.profileTitle, { color: colors.text }]}>
                  {studentName || 'Student'}
                </Text>
                <Text
                  style={[
                    styles.profileSubtitle,
                    { color: colors.textSecondary },
                  ]}
                >
                  {activeProfile
                    ? `${activeProfile.courseName} • ${activeProfile.semester}`
                    : 'Set up your academic profile'}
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
                  {editingName
                    ? 'Cancel'
                    : studentName
                      ? 'Edit Name'
                      : 'Add Name'}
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

            <View style={styles.academicGrid}>
              <View style={styles.academicCell}>
                <Ionicons
                  name="school-outline"
                  size={16}
                  color={colors.orange}
                />
                <View style={styles.academicCellText}>
                  <Text
                    style={[
                      styles.academicCellLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Course
                  </Text>
                  <Text
                    style={[styles.academicCellVal, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {activeProfile?.courseName || 'Not set'}
                  </Text>
                </View>
              </View>

              <View style={styles.academicCell}>
                <Ionicons
                  name="git-branch-outline"
                  size={16}
                  color={colors.orange}
                />
                <View style={styles.academicCellText}>
                  <Text
                    style={[
                      styles.academicCellLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Branch
                  </Text>
                  <Text
                    style={[styles.academicCellVal, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {activeProfile?.branch || 'General'}
                  </Text>
                </View>
              </View>

              <View style={styles.academicCell}>
                <Ionicons
                  name="calendar-outline"
                  size={16}
                  color={colors.orange}
                />
                <View style={styles.academicCellText}>
                  <Text
                    style={[
                      styles.academicCellLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Academic Year
                  </Text>
                  <Text
                    style={[styles.academicCellVal, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {activeProfile?.academicYear || 'Current'}
                  </Text>
                </View>
              </View>

              <View style={styles.academicCell}>
                <Ionicons
                  name="layers-outline"
                  size={16}
                  color={colors.orange}
                />
                <View style={styles.academicCellText}>
                  <Text
                    style={[
                      styles.academicCellLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Semester
                  </Text>
                  <Text
                    style={[styles.academicCellVal, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {activeProfile?.semester || 'Not set'}
                  </Text>
                </View>
              </View>
            </View>

            <View
              style={[styles.divider, { backgroundColor: colors.borderWarm }]}
            />

            <View style={styles.statusRow}>
              <Text
                style={[styles.statusLabel, { color: colors.textSecondary }]}
              >
                Exam Date
              </Text>
              <Text style={[styles.statusValue, { color: colors.text }]}>
                {plan ? formatDisplayDate(plan.setup.examDate) : 'Not set'}
              </Text>
            </View>

            <View style={styles.statusRow}>
              <Text
                style={[styles.statusLabel, { color: colors.textSecondary }]}
              >
                Study Goal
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
        </View>

        {/* My Stats 4-Column Row */}
        <View style={styles.statsSection}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              My Stats
            </Text>
            <Pressable onPress={() => router.push('/(tabs)')}>
              <Text style={[styles.viewAllLink, { color: colors.orange }]}>
                Dashboard →
              </Text>
            </Pressable>
          </View>
          <View style={styles.statsRow}>
            <View
              style={[
                styles.miniStatCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Ionicons name="documents-outline" size={18} color={colors.orange} />
              <Text style={[styles.miniStatValue, { color: colors.text }]}>
                {totalPyqsCount}
              </Text>
              <Text
                style={[styles.miniStatLabel, { color: colors.textSecondary }]}
              >
                PYQs
              </Text>
            </View>

            <View
              style={[
                styles.miniStatCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Ionicons name="pie-chart-outline" size={18} color={colors.orange} />
              <Text style={[styles.miniStatValue, { color: colors.orange }]}>
                {snapshot.hasPlan ? `${snapshot.completionPercent}%` : '0%'}
              </Text>
              <Text
                style={[styles.miniStatLabel, { color: colors.textSecondary }]}
              >
                Plan Goal
              </Text>
            </View>

            <View
              style={[
                styles.miniStatCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Ionicons name="library-outline" size={18} color={colors.success} />
              <Text style={[styles.miniStatValue, { color: colors.text }]}>
                {activeSubjects.length}
              </Text>
              <Text
                style={[styles.miniStatLabel, { color: colors.textSecondary }]}
              >
                Subjects
              </Text>
            </View>

            <View
              style={[
                styles.miniStatCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Ionicons name="trophy-outline" size={18} color={colors.orange} />
              <Text style={[styles.miniStatValue, { color: colors.text }]}>
                {snapshot.totalTopics}
              </Text>
              <Text
                style={[styles.miniStatLabel, { color: colors.textSecondary }]}
              >
                {snapshot.highPriorityTopics} High
              </Text>
            </View>
          </View>
        </View>

        {/* Appearance Section (Compact Segmented Pills) */}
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
          <View style={styles.appearanceTop}>
            <View
              style={[
                styles.appearanceIconTile,
                { backgroundColor: colors.lightOrangeSoft },
              ]}
            >
              <Ionicons
                name={resolvedScheme === 'dark' ? 'moon' : 'sunny'}
                size={22}
                color={colors.orange}
              />
            </View>
            <View style={styles.appearanceCopy}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Appearance
              </Text>
              <Text
                style={[styles.themeSublabel, { color: colors.textSecondary }]}
              >
                Choose your theme ({resolvedScheme === 'dark' ? 'Dark' : 'Light'}{' '}
                active)
              </Text>
            </View>
          </View>

          <View style={styles.themeSegmentRow}>
            {THEME_OPTIONS.map((option) => {
              const selected = themeMode === option.mode;
              return (
                <Pressable
                  key={option.mode}
                  onPress={() => setThemeMode(option.mode)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[
                    styles.themeSegmentBtn,
                    {
                      backgroundColor: selected
                        ? colors.orange
                        : colors.inputBg,
                      borderColor: selected
                        ? colors.orange
                        : colors.borderWarm,
                    },
                  ]}
                >
                  <Ionicons
                    name={option.icon}
                    size={15}
                    color={selected ? '#FFFFFF' : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.themeSegmentText,
                      { color: selected ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {option.shortLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* AI Backend Settings (No API Keys Stored Here!) */}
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
              AI Backend Settings
            </Text>
            <Text style={[styles.themeHint, { color: colors.orange }]}>
              Cloud Server
            </Text>
          </View>
          <Text style={[styles.themeSublabel, { color: colors.textSecondary }]}>
            Your private AI API key stays strictly on your backend server
            (server/.env), never inside this mobile app.
          </Text>

          <Text style={[styles.statusLabel, { color: colors.text }]}>
            Backend Server URL
          </Text>
          <TextInput
            value={backendUrlInput}
            onChangeText={setBackendUrlInput}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="https://your-backend-url.onrender.com"
            placeholderTextColor={colors.textSecondary}
            style={[
              styles.nameInput,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
          />

          <Text style={[styles.statusLabel, { color: colors.text }]}>
            Shared App Access Token (Optional, NOT API Key)
          </Text>
          <TextInput
            value={clientTokenInput}
            onChangeText={setClientTokenInput}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            placeholder="Optional APP_ACCESS_TOKEN set on backend"
            placeholderTextColor={colors.textSecondary}
            style={[
              styles.nameInput,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
          />

          <PrimaryButton
            label="Save & Test Backend Connection"
            icon="cloud-done-outline"
            variant="secondary"
            loading={testingBackend}
            onPress={async () => {
              if (isLikelyGeminiApiKey(clientTokenInput)) {
                setBackendTestMsg(
                  'Blocked: never enter your private AI API key in the mobile app. Put it only in server/.env.'
                );
                return;
              }
              setTestingBackend(true);
              setBackendTestMsg(null);
              try {
                await updateAiPreferences({
                  aiBackendUrl: backendUrlInput,
                  aiClientToken: clientTokenInput,
                });
                const { health, usage } = await testGeminiBackendConnection(
                  backendUrlInput,
                  clientTokenInput
                );
                const quotaText = usage
                  ? ` • Remaining today: ${usage.remainingUserQuota}/${usage.userDailyQuota} (Global ${usage.remainingGlobalQuota}/${usage.globalDailyQuota})`
                  : '';
                setBackendTestMsg(
                  `Connected (${health.modelName}) • AI key ${health.geminiConfigured ? 'configured on server' : 'MISSING on server'}${quotaText}`
                );
              } catch (err) {
                setBackendTestMsg(
                  err instanceof Error ? err.message : 'Connection failed.'
                );
              } finally {
                setTestingBackend(false);
              }
            }}
          />

          {backendTestMsg ? (
            <Text style={[styles.themeSublabel, { color: colors.text }]}>
              {backendTestMsg}
            </Text>
          ) : null}

          <View style={styles.statusRow}>
            <Text style={[styles.statusLabel, { color: colors.textSecondary }]}>
              Cloud AI Privacy Consent
            </Text>
            <Pressable
              onPress={async () => {
                const next = !aiConsentAccepted;
                await updateAiPreferences({
                  aiConsentAccepted: next,
                  aiConsentAcceptedAt: next
                    ? new Date().toISOString()
                    : undefined,
                });
                setAiConsentAccepted(next);
              }}
              style={[
                styles.smallPill,
                {
                  backgroundColor: aiConsentAccepted
                    ? colors.lightOrangeSoft
                    : colors.inputBg,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Text
                style={[
                  styles.smallPillText,
                  { color: aiConsentAccepted ? colors.orange : colors.text },
                ]}
              >
                {aiConsentAccepted ? 'Granted (Tap to Revoke)' : 'Not Granted'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Settings List Cards */}
        <View style={styles.settingsList}>
          {[
            {
              title: 'My Subjects & PDF Materials',
              subtitle: 'Upload syllabus and previous-year papers',
              icon: 'library-outline' as const,
              tint: colors.orange,
              softBg: colors.lightOrangeSoft,
              onPress: () => router.push('/subjects'),
            },
            {
              title: 'Academic Profile & Semester',
              subtitle: 'Manage course, branch, and subjects',
              icon: 'school-outline' as const,
              tint: colors.orange,
              softBg: colors.lightOrangeSoft,
              onPress: () => router.push('/academic-setup'),
            },
            {
              title: plan ? 'Study Preferences' : 'Set Up Revision Plan',
              subtitle: 'Exam date, daily hours, and unavailable days',
              icon: 'options-outline' as const,
              tint: colors.success,
              softBg: colors.successSoft,
              onPress: () => router.push('/plan-setup'),
            },
            {
              title: 'Data Management',
              subtitle: 'Backup, restore & export your study data',
              icon: 'cloud-download-outline' as const,
              tint: colors.orange,
              softBg: colors.lightOrangeSoft,
              onPress: () => router.push('/data-management'),
            },
            {
              title: 'View Welcome Screen',
              subtitle: 'Revisit PrepNova introduction',
              icon: 'sparkles-outline' as const,
              tint: colors.text,
              softBg: colors.inputBg,
              onPress: handleOpenOnboarding,
            },
          ].map((item) => (
            <Pressable
              key={item.title}
              onPress={item.onPress}
              style={({ pressed }) => [
                styles.settingsRowCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                  opacity: pressed ? 0.9 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.settingsRowIcon,
                  { backgroundColor: item.softBg },
                ]}
              >
                <Ionicons name={item.icon} size={20} color={item.tint} />
              </View>
              <View style={styles.settingsRowBody}>
                <Text style={[styles.settingsRowTitle, { color: colors.text }]}>
                  {item.title}
                </Text>
                <Text
                  style={[
                    styles.settingsRowSub,
                    { color: colors.textSecondary },
                  ]}
                >
                  {item.subtitle}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>
          ))}

          <View
            style={[
              styles.settingsRowCard,
              CardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.borderWarm,
              },
            ]}
          >
            <View
              style={[
                styles.settingsRowIcon,
                { backgroundColor: colors.lightOrangeSoft },
              ]}
            >
              <Ionicons
                name="information-circle-outline"
                size={20}
                color={colors.orange}
              />
            </View>
            <View style={styles.settingsRowBody}>
              <Text style={[styles.settingsRowTitle, { color: colors.text }]}>
                About PrepNova
              </Text>
              <Text
                style={[
                  styles.settingsRowSub,
                  { color: colors.textSecondary },
                ]}
              >
                Version 1.0.0 • Offline-first study planner
              </Text>
            </View>
          </View>
        </View>

        <PrimaryButton
          label="Reset App Data"
          icon="trash-outline"
          variant="danger"
          onPress={() => setResetDialogVisible(true)}
        />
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
  topHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  header: {
    flex: 1,
    gap: 3,
  },
  headerGearBtn: {
    width: 42,
    height: 42,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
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
  profileHeroOuter: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  profileHeroBanner: {
    padding: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  heroAvatarCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAvatarInitial: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
  },
  heroBannerTextCol: {
    flex: 1,
    gap: 6,
  },
  studentBadgePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  studentBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  mottoText: {
    fontSize: 14,
    fontStyle: 'italic',
    fontWeight: '700',
  },
  profileInfoBody: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  nameHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  avatarInfo: {
    flex: 1,
    gap: 2,
  },
  profileTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  profileSubtitle: {
    fontSize: 13,
  },
  academicGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  academicCell: {
    width: '47%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  academicCellText: {
    flex: 1,
  },
  academicCellLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  academicCellVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  statsSection: {
    gap: Spacing.sm,
  },
  viewAllLink: {
    fontSize: 13,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  miniStatCard: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: 1,
    paddingVertical: Spacing.sm,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 3,
  },
  miniStatValue: {
    fontSize: 17,
    fontWeight: '800',
  },
  miniStatLabel: {
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  card: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  appearanceTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  appearanceIconTile: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appearanceCopy: {
    flex: 1,
    gap: 2,
  },
  themeSegmentRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  themeSegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  themeSegmentText: {
    fontSize: 13,
    fontWeight: '700',
  },
  settingsList: {
    gap: Spacing.sm,
  },
  settingsRowCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  settingsRowIcon: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsRowBody: {
    flex: 1,
    gap: 2,
  },
  settingsRowTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  settingsRowSub: {
    fontSize: 12,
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
