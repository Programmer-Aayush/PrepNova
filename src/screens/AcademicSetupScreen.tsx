import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { ACADEMIC_PRESETS } from '@/services/academicPresetService';
import {
  createCustomAcademicProfile,
  createProfileFromPresetAndActivate,
  getInitializedAcademicState,
  switchActiveProfile,
  updateAcademicProfileDetails,
} from '@/services/subjectService';
import { AcademicStoreState } from '@/types/planner';

export function AcademicSetupScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const [state, setState] = useState<AcademicStoreState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showCustomForm, setShowCustomForm] = useState(false);
  const [courseName, setCourseName] = useState('');
  const [branch, setBranch] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [semester, setSemester] = useState('');
  const [editingActiveProfile, setEditingActiveProfile] = useState(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const initialized = await getInitializedAcademicState();
      setState(initialized);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadState();
    }, [loadState])
  );

  const activeProfile =
    state?.profiles.find((p) => p.id === state.activeProfileId) ??
    state?.profiles[0] ??
    null;

  const handleSelectProfile = async (profileId: string) => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const next = await switchActiveProfile(profileId);
      setState(next);
      setStatusMessage('Switched active academic profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyPreset = async (presetId: string) => {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const existing = state?.profiles.find((p) => p.presetId === presetId);
      if (existing) {
        const next = await switchActiveProfile(existing.id);
        setState(next);
        setStatusMessage(`Switched to ${existing.courseName} – ${existing.semester}.`);
      } else {
        const { state: next, profile } =
          await createProfileFromPresetAndActivate(presetId);
        setState(next);
        setStatusMessage(
          `Created and activated ${profile.courseName} – ${profile.semester}.`
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const openEditCurrentProfile = () => {
    if (!activeProfile) {
      return;
    }
    setCourseName(activeProfile.courseName);
    setBranch(activeProfile.branch);
    setAcademicYear(activeProfile.academicYear);
    setSemester(activeProfile.semester);
    setEditingActiveProfile(true);
    setShowCustomForm(true);
    setErrorMessage(null);
  };

  const openNewCustomForm = () => {
    setCourseName('');
    setBranch('');
    setAcademicYear('First Year');
    setSemester('Semester 1');
    setEditingActiveProfile(false);
    setShowCustomForm(true);
    setErrorMessage(null);
  };

  const handleSaveCustomProfile = async () => {
    if (!courseName.trim() || !academicYear.trim() || !semester.trim()) {
      setErrorMessage(
        'Please enter course name, academic year, and semester.'
      );
      return;
    }

    setBusy(true);
    setErrorMessage(null);
    try {
      if (editingActiveProfile && activeProfile) {
        const next = await updateAcademicProfileDetails(activeProfile.id, {
          courseName,
          branch,
          academicYear,
          semester,
        });
        setState(next);
        setStatusMessage('Academic profile updated.');
      } else {
        const { state: next } = await createCustomAcademicProfile({
          courseName,
          branch,
          academicYear,
          semester,
        });
        setState(next);
        setStatusMessage('Custom academic profile created.');
      }
      setShowCustomForm(false);
    } finally {
      setBusy(false);
    }
  };

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/subjects');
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
          Academic Profile Setup
        </Text>
        <View style={styles.spacer} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.orange} />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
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

            {/* Active Profile Summary */}
            {activeProfile ? (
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
                <View style={styles.cardHeader}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    Active Academic Profile
                  </Text>
                  <Pressable
                    onPress={openEditCurrentProfile}
                    style={[
                      styles.smallPill,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.borderWarm,
                      },
                    ]}
                  >
                    <Text style={[styles.smallPillText, { color: colors.text }]}>
                      Edit Details
                    </Text>
                  </Pressable>
                </View>

                <Text style={[styles.activeCourse, { color: colors.orange }]}>
                  {activeProfile.courseName}
                </Text>
                <Text
                  style={[
                    styles.activeMeta,
                    { color: colors.textSecondary },
                  ]}
                >
                  {[
                    activeProfile.branch,
                    activeProfile.academicYear,
                    activeProfile.semester,
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </Text>

                <PrimaryButton
                  label="Go to My Subjects"
                  icon="library-outline"
                  onPress={() => router.replace('/subjects')}
                />
              </View>
            ) : null}

            {/* Saved Profiles Switcher */}
            {state && state.profiles.length > 1 ? (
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
                  Your Saved Profiles
                </Text>
                <View style={styles.presetList}>
                  {state.profiles.map((prof) => {
                    const isActive = prof.id === activeProfile?.id;
                    const count = state.subjects.filter(
                      (s) => s.profileId === prof.id && s.status === 'active'
                    ).length;
                    return (
                      <Pressable
                        key={prof.id}
                        onPress={() => handleSelectProfile(prof.id)}
                        disabled={busy}
                        style={[
                          styles.presetRow,
                          {
                            backgroundColor: isActive
                              ? colors.lightOrangeSoft
                              : colors.inputBg,
                            borderColor: isActive
                              ? colors.orange
                              : colors.borderWarm,
                          },
                        ]}
                      >
                        <View style={styles.presetText}>
                          <Text
                            style={[styles.presetTitle, { color: colors.text }]}
                          >
                            {prof.courseName} – {prof.semester}
                          </Text>
                          <Text
                            style={[
                              styles.presetSub,
                              { color: colors.textSecondary },
                            ]}
                          >
                            {prof.academicYear} • {count} subject
                            {count === 1 ? '' : 's'}
                          </Text>
                        </View>
                        <Ionicons
                          name={
                            isActive
                              ? 'checkmark-circle'
                              : 'radio-button-off'
                          }
                          size={20}
                          color={
                            isActive ? colors.orange : colors.textSecondary
                          }
                        />
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* Ready-Made Presets */}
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
                Course & Semester Presets
              </Text>
              <Text style={[styles.helper, { color: colors.textSecondary }]}>
                Start immediately with First Year Engineering – Semester 1 (6
                subjects included) or choose another program.
              </Text>

              <View style={styles.presetList}>
                {ACADEMIC_PRESETS.map((preset) => {
                  const isActivePreset =
                    activeProfile?.presetId === preset.id;
                  return (
                    <Pressable
                      key={preset.id}
                      onPress={() => handleApplyPreset(preset.id)}
                      disabled={busy}
                      style={[
                        styles.presetRow,
                        {
                          backgroundColor: isActivePreset
                            ? colors.lightOrangeSoft
                            : colors.inputBg,
                          borderColor: isActivePreset
                            ? colors.orange
                            : colors.borderWarm,
                        },
                      ]}
                    >
                      <View style={styles.presetText}>
                        <Text
                          style={[styles.presetTitle, { color: colors.text }]}
                        >
                          {preset.label}
                        </Text>
                        <Text
                          style={[
                            styles.presetSub,
                            { color: colors.textSecondary },
                          ]}
                        >
                          {preset.description}
                        </Text>
                      </View>
                      <Ionicons
                        name={
                          isActivePreset
                            ? 'checkmark-circle'
                            : 'add-circle-outline'
                        }
                        size={20}
                        color={colors.orange}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Custom Course / Semester Form */}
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
                Custom Course / Branch / Semester
              </Text>
              <Text style={[styles.helper, { color: colors.textSecondary }]}>
                Works for Engineering, Science, Commerce, Arts, Diploma, or any
                university program.
              </Text>

              {!showCustomForm ? (
                <PrimaryButton
                  label="Create Custom Academic Profile"
                  icon="add-outline"
                  variant="secondary"
                  onPress={openNewCustomForm}
                />
              ) : (
                <View style={styles.formFields}>
                  <View style={styles.fieldGroup}>
                    <Text style={[styles.label, { color: colors.text }]}>
                      Course / Program Name
                    </Text>
                    <TextInput
                      value={courseName}
                      onChangeText={setCourseName}
                      placeholder="e.g., BSc Computer Science, BCom, Diploma IT"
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

                  <View style={styles.fieldGroup}>
                    <Text style={[styles.label, { color: colors.text }]}>
                      Branch / Specialization (Optional)
                    </Text>
                    <TextInput
                      value={branch}
                      onChangeText={setBranch}
                      placeholder="e.g., Computer Engineering, Accounting"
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

                  <View style={styles.rowFields}>
                    <View style={styles.halfField}>
                      <Text style={[styles.label, { color: colors.text }]}>
                        Academic Year
                      </Text>
                      <TextInput
                        value={academicYear}
                        onChangeText={setAcademicYear}
                        placeholder="First Year"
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

                    <View style={styles.halfField}>
                      <Text style={[styles.label, { color: colors.text }]}>
                        Semester
                      </Text>
                      <TextInput
                        value={semester}
                        onChangeText={setSemester}
                        placeholder="Semester 1"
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

                  <View style={styles.formActions}>
                    <PrimaryButton
                      label="Cancel"
                      variant="secondary"
                      onPress={() => setShowCustomForm(false)}
                      style={styles.flex}
                    />
                    <PrimaryButton
                      label={editingActiveProfile ? 'Save Changes' : 'Create'}
                      onPress={handleSaveCustomProfile}
                      loading={busy}
                      style={styles.flex}
                    />
                  </View>
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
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
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  spacer: {
    width: 36,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
    padding: Spacing.md,
    borderRadius: Radius.md,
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
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  smallPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  smallPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  activeCourse: {
    fontSize: 18,
    fontWeight: '800',
  },
  activeMeta: {
    fontSize: 13,
    fontWeight: '500',
  },
  helper: {
    fontSize: 13,
    lineHeight: 19,
  },
  presetList: {
    gap: Spacing.sm,
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  presetText: {
    flex: 1,
    gap: 2,
  },
  presetTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  presetSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  formFields: {
    gap: Spacing.md,
  },
  fieldGroup: {
    gap: 5,
  },
  rowFields: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  halfField: {
    flex: 1,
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
    height: 44,
    fontSize: 14,
  },
  formActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
});
