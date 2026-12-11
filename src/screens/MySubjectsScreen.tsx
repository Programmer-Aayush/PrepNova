import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SubjectCard } from '@/components/SubjectCard';
import { SubjectFormModal } from '@/components/SubjectFormModal';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { computeSubjectMaterialStatus } from '@/services/academicPresetService';
import {
  addCustomSubject,
  assignUnassignedPyqToSubject,
  assignUnassignedSyllabusToSubject,
  deleteSubjectPermanently,
  dismissUnassignedMaterials,
  getInitializedAcademicState,
  setSubjectArchiveStatus,
  updateSubjectDetails,
} from '@/services/subjectService';
import { AcademicStoreState, Subject } from '@/types/planner';

export function MySubjectsScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const [state, setState] = useState<AcademicStoreState | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'active' | 'archived'>('active');
  const [formVisible, setFormVisible] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [pendingDeleteSubject, setPendingDeleteSubject] =
    useState<Subject | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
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
      loadWorkspace();
    }, [loadWorkspace])
  );

  const activeProfile =
    state?.profiles.find((p) => p.id === state.activeProfileId) ??
    state?.profiles[0] ??
    null;

  const profileSubjects = useMemo(() => {
    if (!state || !activeProfile) {
      return [];
    }
    return state.subjects.filter((s) => s.profileId === activeProfile.id);
  }, [state, activeProfile]);

  const activeSubjects = useMemo(
    () => profileSubjects.filter((s) => s.status === 'active'),
    [profileSubjects]
  );
  const archivedSubjects = useMemo(
    () => profileSubjects.filter((s) => s.status === 'archived'),
    [profileSubjects]
  );
  const displayedSubjects =
    viewMode === 'active' ? activeSubjects : archivedSubjects;

  const handleSaveSubjectForm = async (values: {
    shortCode: string;
    name: string;
    academicYear: string;
    semester: string;
  }) => {
    if (!activeProfile) {
      return;
    }

    if (editingSubject) {
      const next = await updateSubjectDetails(editingSubject.id, values);
      setState(next);
      setStatusMessage(`Updated ${values.shortCode} – ${values.name}.`);
    } else {
      const { state: next } = await addCustomSubject({
        profileId: activeProfile.id,
        ...values,
      });
      setState(next);
      setViewMode('active');
      setStatusMessage(`Added ${values.shortCode} – ${values.name}.`);
    }
    setEditingSubject(null);
  };

  const handleToggleArchive = async (subject: Subject) => {
    const nextStatus = subject.status === 'archived' ? 'active' : 'archived';
    const next = await setSubjectArchiveStatus(subject.id, nextStatus);
    setState(next);
    setStatusMessage(
      nextStatus === 'archived'
        ? `Archived ${subject.shortCode}.`
        : `Restored ${subject.shortCode}.`
    );
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteSubject) {
      return;
    }
    const target = pendingDeleteSubject;
    setPendingDeleteSubject(null);
    const next = await deleteSubjectPermanently(target.id);
    setState(next);
    setStatusMessage(`Deleted ${target.shortCode} and its local materials.`);
  };

  const handleAssignUnassignedSyllabus = async (subjectId: string) => {
    const next = await assignUnassignedSyllabusToSubject(subjectId);
    setState(next);
    setStatusMessage('Assigned saved syllabus to subject.');
  };

  const handleAssignUnassignedPyq = async (
    pyqId: string,
    subjectId: string
  ) => {
    const next = await assignUnassignedPyqToSubject(pyqId, subjectId);
    setState(next);
    setStatusMessage('Assigned saved PYQ paper to subject.');
  };

  const handleDismissUnassigned = async () => {
    const next = await dismissUnassignedMaterials();
    setState(next);
  };

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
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
          My Subjects
        </Text>

        <Pressable
          onPress={() => {
            setEditingSubject(null);
            setFormVisible(true);
          }}
          style={[styles.addBtnPill, { backgroundColor: colors.orange }]}
        >
          <Ionicons name="add" size={16} color="#FFFFFF" />
          <Text style={styles.addBtnText}>Add</Text>
        </Pressable>
      </View>

      {loading || !state ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.orange} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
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

          {/* Academic Profile Banner */}
          {activeProfile ? (
            <View
              style={[
                styles.profileCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <View style={styles.profileInfo}>
                <Text style={[styles.eyebrow, { color: colors.orange }]}>
                  ACTIVE COURSE & SEMESTER
                </Text>
                <Text style={[styles.courseTitle, { color: colors.text }]}>
                  {activeProfile.courseName}
                </Text>
                <Text
                  style={[styles.courseSub, { color: colors.textSecondary }]}
                >
                  {[
                    activeProfile.branch,
                    activeProfile.academicYear,
                    activeProfile.semester,
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </Text>
              </View>

              <Pressable
                onPress={() => router.push('/academic-setup')}
                style={[
                  styles.changeCourseBtn,
                  { backgroundColor: colors.lightOrange },
                ]}
              >
                <Ionicons
                  name="swap-horizontal-outline"
                  size={15}
                  color={colors.lightOrangeText}
                />
                <Text
                  style={[
                    styles.changeCourseText,
                    { color: colors.lightOrangeText },
                  ]}
                >
                  Course / Sem
                </Text>
              </Pressable>
            </View>
          ) : null}

          <PrimaryButton
            label="Upload Combined Semester Syllabus (Optional)"
            icon="layers-outline"
            variant="outline"
            onPress={() => router.push('/combined-syllabus')}
          />

          {/* Unassigned Legacy Materials Migration Section */}
          {state.unassigned &&
          (state.unassigned.syllabusText || state.unassigned.pyqs.length > 0) ? (
            <View
              style={[
                styles.unassignedCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.orange,
                },
              ]}
            >
              <View style={styles.unassignedHeader}>
                <View style={styles.unassignedTitleRow}>
                  <Ionicons
                    name="folder-open-outline"
                    size={18}
                    color={colors.orange}
                  />
                  <Text style={[styles.unassignedTitle, { color: colors.text }]}>
                    Unassigned Materials (Migrated)
                  </Text>
                </View>
                <Pressable onPress={handleDismissUnassigned}>
                  <Text
                    style={[
                      styles.dismissText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Dismiss
                  </Text>
                </Pressable>
              </View>

              <Text
                style={[
                  styles.unassignedDesc,
                  { color: colors.textSecondary },
                ]}
              >
                Your earlier syllabus and PYQ records were preserved safely.
                Assign each item to the matching subject below:
              </Text>

              {state.unassigned.syllabusText && activeSubjects.length > 0 ? (
                <View
                  style={[
                    styles.unassignedItem,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Text
                    style={[styles.unassignedItemLabel, { color: colors.text }]}
                  >
                    Legacy Syllabus Text
                  </Text>
                  <Text
                    style={[
                      styles.unassignedPreview,
                      { color: colors.textSecondary },
                    ]}
                    numberOfLines={2}
                  >
                    {state.unassigned.syllabusText}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.assignRow}
                  >
                    {activeSubjects.map((subj) => (
                      <Pressable
                        key={`assign_syl_${subj.id}`}
                        onPress={() => handleAssignUnassignedSyllabus(subj.id)}
                        style={[
                          styles.assignChip,
                          { backgroundColor: colors.lightOrange },
                        ]}
                      >
                        <Text
                          style={[
                            styles.assignChipText,
                            { color: colors.lightOrangeText },
                          ]}
                        >
                          Assign to {subj.shortCode}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              {state.unassigned.pyqs.map((pyq) => (
                <View
                  key={pyq.id}
                  style={[
                    styles.unassignedItem,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Text
                    style={[styles.unassignedItemLabel, { color: colors.text }]}
                  >
                    {pyq.title || 'Legacy PYQ Paper'}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.assignRow}
                  >
                    {activeSubjects.map((subj) => (
                      <Pressable
                        key={`assign_${pyq.id}_${subj.id}`}
                        onPress={() =>
                          handleAssignUnassignedPyq(pyq.id, subj.id)
                        }
                        style={[
                          styles.assignChip,
                          { backgroundColor: colors.lightOrange },
                        ]}
                      >
                        <Text
                          style={[
                            styles.assignChipText,
                            { color: colors.lightOrangeText },
                          ]}
                        >
                          → {subj.shortCode}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ))}
            </View>
          ) : null}

          {/* Active / Archived Switcher */}
          <View style={styles.toggleRow}>
            <Pressable
              onPress={() => setViewMode('active')}
              style={[
                styles.togglePill,
                {
                  backgroundColor:
                    viewMode === 'active' ? colors.orange : colors.card,
                  borderColor:
                    viewMode === 'active' ? colors.orange : colors.borderWarm,
                },
              ]}
            >
              <Text
                style={[
                  styles.toggleText,
                  {
                    color:
                      viewMode === 'active' ? '#FFFFFF' : colors.textSecondary,
                  },
                ]}
              >
                Active ({activeSubjects.length})
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setViewMode('archived')}
              style={[
                styles.togglePill,
                {
                  backgroundColor:
                    viewMode === 'archived' ? colors.orange : colors.card,
                  borderColor:
                    viewMode === 'archived' ? colors.orange : colors.borderWarm,
                },
              ]}
            >
              <Text
                style={[
                  styles.toggleText,
                  {
                    color:
                      viewMode === 'archived'
                        ? '#FFFFFF'
                        : colors.textSecondary,
                  },
                ]}
              >
                Archived ({archivedSubjects.length})
              </Text>
            </Pressable>
          </View>

          {displayedSubjects.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Ionicons
                name="library-outline"
                size={32}
                color={colors.orange}
              />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {viewMode === 'active'
                  ? 'No Active Subjects Yet'
                  : 'No Archived Subjects'}
              </Text>
              <Text
                style={[styles.emptyBody, { color: colors.textSecondary }]}
              >
                {viewMode === 'active'
                  ? 'Add your subjects or choose a preset from Academic Profile Setup.'
                  : 'Subjects you archive appear here and can be restored anytime.'}
              </Text>
              {viewMode === 'active' ? (
                <PrimaryButton
                  label="Add Custom Subject"
                  icon="add-outline"
                  onPress={() => {
                    setEditingSubject(null);
                    setFormVisible(true);
                  }}
                  style={styles.fullWidth}
                />
              ) : null}
            </View>
          ) : (
            <View style={styles.subjectsList}>
              {displayedSubjects.map((subject) => {
                const syllabusDoc = state.syllabusDocs.find(
                  (d) => d.subjectId === subject.id
                );
                const pyqDocs = state.pyqDocs.filter(
                  (d) => d.subjectId === subject.id
                );
                const topicsResult = state.subjectTopics[subject.id];
                const statusLabel = computeSubjectMaterialStatus({
                  syllabusDoc,
                  pyqDocs,
                  topicsResult,
                });

                return (
                  <SubjectCard
                    key={subject.id}
                    subject={subject}
                    hasSyllabus={Boolean(
                      syllabusDoc &&
                        (syllabusDoc.extractedText.trim() ||
                          syllabusDoc.localFileUri)
                    )}
                    pyqCount={pyqDocs.length}
                    topicCount={topicsResult?.topics.length ?? 0}
                    statusLabel={statusLabel}
                    onOpen={(item) => router.push(`/subject/${item.id}`)}
                    onEdit={(item) => {
                      setEditingSubject(item);
                      setFormVisible(true);
                    }}
                    onToggleArchive={handleToggleArchive}
                    onDelete={(item) => setPendingDeleteSubject(item)}
                  />
                );
              })}
            </View>
          )}
        </ScrollView>
      )}

      <SubjectFormModal
        key={editingSubject?.id ?? (formVisible ? 'new_subj' : 'closed_subj')}
        visible={formVisible}
        editingSubject={editingSubject}
        defaultAcademicYear={activeProfile?.academicYear ?? 'First Year'}
        defaultSemester={activeProfile?.semester ?? 'Semester 1'}
        onClose={() => {
          setFormVisible(false);
          setEditingSubject(null);
        }}
        onSave={handleSaveSubjectForm}
      />

      <ConfirmDialog
        visible={pendingDeleteSubject !== null}
        title="Delete Subject?"
        message={`Permanently delete "${pendingDeleteSubject?.shortCode} – ${pendingDeleteSubject?.name}" and all its uploaded PDFs, PYQs, and topic analysis? You can Archive it instead if you want to keep its data.`}
        confirmLabel="Delete Permanently"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteSubject(null)}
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
    gap: Spacing.sm,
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
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
  },
  addBtnPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.pill,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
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
  profileCard: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  profileInfo: {
    flex: 1,
    gap: 3,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  courseTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  courseSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  changeCourseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radius.md,
  },
  changeCourseText: {
    fontSize: 12,
    fontWeight: '700',
  },
  unassignedCard: {
    borderRadius: Radius.xl,
    padding: Spacing.lg,
    borderWidth: 1.5,
    gap: Spacing.md,
  },
  unassignedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  unassignedTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  unassignedTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  dismissText: {
    fontSize: 12,
    fontWeight: '600',
  },
  unassignedDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  unassignedItem: {
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  unassignedItemLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  unassignedPreview: {
    fontSize: 12,
  },
  assignRow: {
    gap: Spacing.xs,
    paddingTop: 4,
  },
  assignChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
  },
  assignChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  toggleRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  togglePill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.pill,
    borderWidth: 1,
    alignItems: 'center',
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    borderWidth: 1,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  fullWidth: {
    alignSelf: 'stretch',
    marginTop: Spacing.xs,
  },
  subjectsList: {
    gap: Spacing.md,
  },
});
