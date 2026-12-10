import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { Subject } from '@/types/planner';

interface SubjectFormModalProps {
  visible: boolean;
  editingSubject: Subject | null;
  defaultAcademicYear: string;
  defaultSemester: string;
  onClose: () => void;
  onSave: (values: {
    shortCode: string;
    name: string;
    academicYear: string;
    semester: string;
  }) => void;
}

export function SubjectFormModal({
  visible,
  editingSubject,
  defaultAcademicYear,
  defaultSemester,
  onClose,
  onSave,
}: SubjectFormModalProps) {
  const { colors } = useAppTheme();

  const [shortCode, setShortCode] = useState(editingSubject?.shortCode ?? '');
  const [name, setName] = useState(editingSubject?.name ?? '');
  const [academicYear, setAcademicYear] = useState(
    editingSubject?.academicYear ?? defaultAcademicYear
  );
  const [semester, setSemester] = useState(
    editingSubject?.semester ?? defaultSemester
  );
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = () => {
    const cleanCode = shortCode.trim().toUpperCase();
    const cleanName = name.trim();

    if (!cleanCode) {
      setError('Enter a short code (e.g., AM1, DSA, ECON).');
      return;
    }
    if (cleanCode.length > 10) {
      setError('Short code should be 10 characters or fewer.');
      return;
    }
    if (!cleanName) {
      setError('Enter the full subject name.');
      return;
    }

    onSave({
      shortCode: cleanCode,
      name: cleanName,
      academicYear: academicYear.trim() || defaultAcademicYear,
      semester: semester.trim() || defaultSemester,
    });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.card,
              borderColor: colors.borderWarm,
            },
          ]}
        >
          <View
            style={[styles.header, { borderBottomColor: colors.borderWarm }]}
          >
            <Text style={[styles.title, { color: colors.text }]}>
              {editingSubject ? 'Edit Subject' : 'Add Custom Subject'}
            </Text>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          </View>

          <View style={styles.body}>
            {error ? (
              <View
                style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}
              >
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {error}
                </Text>
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text }]}>
                Subject Short Code
              </Text>
              <TextInput
                value={shortCode}
                onChangeText={(text) => {
                  setShortCode(text.toUpperCase());
                  setError(null);
                }}
                placeholder="e.g., AM1, DSA, BIO101"
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="characters"
                maxLength={10}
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
                Full Subject Name
              </Text>
              <TextInput
                value={name}
                onChangeText={(text) => {
                  setName(text);
                  setError(null);
                }}
                placeholder="e.g., Applied Mathematics 1"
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
          </View>

          <View
            style={[styles.footer, { borderTopColor: colors.borderWarm }]}
          >
            <PrimaryButton
              label={editingSubject ? 'Save Subject' : 'Add Subject'}
              icon="checkmark-circle-outline"
              onPress={handleSubmit}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderWidth: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  errorBox: {
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  fieldGroup: {
    gap: 6,
  },
  rowFields: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  halfField: {
    flex: 1,
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    height: 44,
    fontSize: 14,
  },
  footer: {
    padding: Spacing.lg,
    borderTopWidth: 1,
  },
});
