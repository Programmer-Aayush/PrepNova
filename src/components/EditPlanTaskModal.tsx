import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import {
  ALL_TASK_TYPES,
  formatDisplayDate,
  formatDuration,
  getAvailableStudyDates,
  getTodayDateString,
} from '@/services/planGeneratorService';
import {
  RevisionPlan,
  RevisionPlanDay,
  RevisionTaskType,
  TopicAnalysisItem,
} from '@/types/planner';

interface EditPlanTaskModalProps {
  visible: boolean;
  plan: RevisionPlan;
  day: RevisionPlanDay | null;
  availableTopics: TopicAnalysisItem[];
  onClose: () => void;
  onSave: (
    dayId: string,
    updates: {
      date: string;
      taskType: RevisionTaskType;
      estimatedMinutes: number;
      topics: string[];
      topicIds: string[];
    }
  ) => string | null;
}

const DURATION_PRESETS = [30, 60, 90, 120, 180, 240];

export function EditPlanTaskModal({
  visible,
  plan,
  day,
  availableTopics,
  onClose,
  onSave,
}: EditPlanTaskModalProps) {
  const { colors } = useAppTheme();
  const todayStr = getTodayDateString();

  const [date, setDate] = useState(day?.date ?? '');
  const [taskType, setTaskType] = useState<RevisionTaskType>(
    day?.taskType ?? 'Revise'
  );
  const [estimatedMinutes, setEstimatedMinutes] = useState(
    day?.estimatedMinutes ?? 60
  );
  const [selectedTopicNames, setSelectedTopicNames] = useState<string[]>(
    day?.topics ?? []
  );
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>(
    day?.topicIds ?? []
  );
  const [error, setError] = useState<string | null>(null);

  const maxMinutes = plan.setup.dailyHours * 60;
  const allowedDurations = useMemo(
    () => DURATION_PRESETS.filter((mins) => mins <= maxMinutes),
    [maxMinutes]
  );

  const quickDates = useMemo(
    () =>
      getAvailableStudyDates(
        todayStr,
        plan.setup.examDate,
        plan.setup.unavailableDates
      ).slice(0, 14),
    [todayStr, plan.setup.examDate, plan.setup.unavailableDates]
  );

  if (!day) {
    return null;
  }

  const toggleTopic = (topic: TopicAnalysisItem) => {
    const exists = selectedTopicIds.includes(topic.id);
    if (exists) {
      setSelectedTopicIds((prev) => prev.filter((id) => id !== topic.id));
      setSelectedTopicNames((prev) =>
        prev.filter((name) => name !== topic.topicName)
      );
    } else {
      setSelectedTopicIds((prev) => [...prev, topic.id]);
      setSelectedTopicNames((prev) => [...prev, topic.topicName]);
    }
    setError(null);
  };

  const handleSave = () => {
    const validationError = onSave(day.id, {
      date,
      taskType,
      estimatedMinutes,
      topics: selectedTopicNames,
      topicIds: selectedTopicIds,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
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
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: colors.text }]}>
                Edit Scheduled Task
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Day {day.dayNumber} • Daily limit {formatDuration(maxMinutes)}
              </Text>
            </View>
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

          <ScrollView
            style={styles.bodyScroll}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {error ? (
              <View
                style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}
              >
                <Ionicons name="alert-circle" size={16} color={colors.danger} />
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {error}
                </Text>
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text }]}>
                Reschedule Date (YYYY-MM-DD)
              </Text>
              <TextInput
                value={date}
                onChangeText={(text) => {
                  setDate(text);
                  setError(null);
                }}
                placeholder="YYYY-MM-DD"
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
              {quickDates.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsRow}
                >
                  {quickDates.map((d) => {
                    const active = date === d;
                    return (
                      <Pressable
                        key={d}
                        onPress={() => {
                          setDate(d);
                          setError(null);
                        }}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active
                              ? colors.orange
                              : colors.inputBg,
                            borderColor: active
                              ? colors.orange
                              : colors.borderWarm,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: active ? '#FFFFFF' : colors.text },
                          ]}
                        >
                          {formatDisplayDate(d)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text }]}>
                Task Type
              </Text>
              <View style={styles.wrapRow}>
                {ALL_TASK_TYPES.map((type) => {
                  const active = taskType === type;
                  return (
                    <Pressable
                      key={type}
                      onPress={() => setTaskType(type)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? colors.orange
                            : colors.inputBg,
                          borderColor: active
                            ? colors.orange
                            : colors.borderWarm,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {type}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text }]}>
                Estimated Duration
              </Text>
              <View style={styles.wrapRow}>
                {allowedDurations.map((mins) => {
                  const active = estimatedMinutes === mins;
                  return (
                    <Pressable
                      key={mins}
                      onPress={() => {
                        setEstimatedMinutes(mins);
                        setError(null);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? colors.orange
                            : colors.inputBg,
                          borderColor: active
                            ? colors.orange
                            : colors.borderWarm,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {formatDuration(mins)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {availableTopics.length > 0 ? (
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: colors.text }]}>
                  Scheduled Topics ({selectedTopicIds.length} selected)
                </Text>
                <View style={styles.topicsList}>
                  {availableTopics.slice(0, 30).map((topic) => {
                    const selected = selectedTopicIds.includes(topic.id);
                    return (
                      <Pressable
                        key={topic.id}
                        onPress={() => toggleTopic(topic)}
                        style={[
                          styles.topicOption,
                          {
                            backgroundColor: selected
                              ? colors.lightOrangeSoft
                              : colors.inputBg,
                            borderColor: selected
                              ? colors.orange
                              : colors.borderWarm,
                          },
                        ]}
                      >
                        <Ionicons
                          name={selected ? 'checkbox' : 'square-outline'}
                          size={18}
                          color={selected ? colors.orange : colors.textSecondary}
                        />
                        <Text
                          style={[styles.topicOptionText, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {topic.subjectShortCode
                            ? `[${topic.subjectShortCode}] ${topic.topicName}`
                            : topic.topicName}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </ScrollView>

          <View
            style={[styles.footer, { borderTopColor: colors.borderWarm }]}
          >
            <PrimaryButton
              label="Save Task Changes"
              icon="checkmark-circle-outline"
              onPress={handleSave}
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
    maxHeight: '88%',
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
    gap: Spacing.md,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyScroll: {
    maxHeight: 460,
  },
  bodyContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  fieldGroup: {
    gap: Spacing.sm,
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
    fontWeight: '600',
  },
  chipsRow: {
    gap: Spacing.sm,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  topicsList: {
    gap: Spacing.xs,
  },
  topicOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  topicOptionText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  footer: {
    padding: Spacing.lg,
    borderTopWidth: 1,
  },
});
