import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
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
import { TopicAnalysisItem, TopicPriority } from '@/types/planner';

interface TopicDetailModalProps {
  visible: boolean;
  topic: TopicAnalysisItem | null;
  onClose: () => void;
  onSave: (
    topicId: string,
    updates: {
      topicName: string;
      priority: TopicPriority;
      relatedKeywords: string[];
    }
  ) => void;
}

const PRIORITIES: TopicPriority[] = ['High', 'Medium', 'Low'];

export function TopicDetailModal({
  visible,
  topic,
  onClose,
  onSave,
}: TopicDetailModalProps) {
  const { colors } = useAppTheme();
  const [topicName, setTopicName] = useState(topic?.topicName ?? '');
  const [priority, setPriority] = useState<TopicPriority>(
    topic?.priority ?? 'Medium'
  );
  const [keywordsText, setKeywordsText] = useState(
    (topic?.relatedKeywords ?? []).join(', ')
  );
  const [error, setError] = useState<string | null>(null);

  if (!topic) {
    return null;
  }

  const handleSave = () => {
    const trimmedName = topicName.trim();
    if (!trimmedName) {
      setError('Topic name cannot be empty.');
      return;
    }

    const keywords = keywordsText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    onSave(topic.id, {
      topicName: trimmedName,
      priority,
      relatedKeywords: keywords,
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
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: colors.text }]}>
                Topic Details & Edit
              </Text>
              <Text
                style={[styles.moduleLabel, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {topic.moduleName}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.inputBg, borderColor: colors.borderWarm },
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
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text }]}>
                Topic Name
              </Text>
              <TextInput
                value={topicName}
                onChangeText={(text) => {
                  setTopicName(text);
                  setError(null);
                }}
                placeholder="Enter topic name"
                placeholderTextColor={colors.textSecondary}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: error ? colors.danger : colors.border,
                    color: colors.text,
                  },
                ]}
              />
              {error ? (
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {error}
                </Text>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text }]}>
                Priority Level
              </Text>
              <View style={styles.priorityRow}>
                {PRIORITIES.map((item) => {
                  const active = priority === item;
                  return (
                    <Pressable
                      key={item}
                      onPress={() => setPriority(item)}
                      style={[
                        styles.priorityPill,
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
                          styles.priorityText,
                          {
                            color: active ? '#FFFFFF' : colors.text,
                          },
                        ]}
                      >
                        {item}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.text }]}>
                Related Keywords / Alternative Names
              </Text>
              <Text style={[styles.helper, { color: colors.textSecondary }]}>
                Comma-separated keywords used to match this topic across PYQs.
              </Text>
              <TextInput
                value={keywordsText}
                onChangeText={setKeywordsText}
                placeholder="e.g., round robin, time quantum, rr scheduling"
                placeholderTextColor={colors.textSecondary}
                multiline
                textAlignVertical="top"
                style={[
                  styles.input,
                  styles.keywordsInput,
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
                Matched PYQ Questions ({topic.matchedQuestions?.length ?? 0})
              </Text>
              {topic.matchedQuestions && topic.matchedQuestions.length > 0 ? (
                <View style={styles.questionsList}>
                  {topic.matchedQuestions.map((q) => (
                    <View
                      key={q.id}
                      style={[
                        styles.questionCard,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor: colors.borderWarm,
                        },
                      ]}
                    >
                      <View style={styles.questionHeader}>
                        <View
                          style={[
                            styles.yearBadge,
                            { backgroundColor: colors.lightOrangeSoft },
                          ]}
                        >
                          <Text
                            style={[
                              styles.yearBadgeText,
                              { color: colors.orange },
                            ]}
                          >
                            {q.yearLabel}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.paperTitle,
                            { color: colors.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {q.pyqTitle}
                        </Text>
                      </View>
                      <Text
                        style={[styles.questionText, { color: colors.text }]}
                      >
                        {q.questionText}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <View
                  style={[
                    styles.emptyQuestions,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderWarm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.emptyQuestionsText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    No questions matched yet. Try adding related keywords above
                    and saving.
                  </Text>
                </View>
              )}
            </View>
          </ScrollView>

          <View
            style={[styles.footer, { borderTopColor: colors.borderWarm }]}
          >
            <PrimaryButton
              label="Save Topic Changes"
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
  moduleLabel: {
    fontSize: 13,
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
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
  },
  helper: {
    fontSize: 12,
    lineHeight: 17,
  },
  input: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    fontSize: 14,
  },
  keywordsInput: {
    minHeight: 76,
    lineHeight: 19,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  priorityRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  priorityPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  priorityText: {
    fontSize: 13,
    fontWeight: '700',
  },
  questionsList: {
    gap: Spacing.sm,
  },
  questionCard: {
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    gap: 6,
  },
  questionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  yearBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  yearBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  paperTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  questionText: {
    fontSize: 13,
    lineHeight: 19,
  },
  emptyQuestions: {
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
  },
  emptyQuestionsText: {
    fontSize: 13,
    lineHeight: 19,
  },
  footer: {
    padding: Spacing.lg,
    borderTopWidth: 1,
  },
});
