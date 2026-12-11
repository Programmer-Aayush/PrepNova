import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SUBJECT_CUBE_BY_CODE } from '@/components/FrontHeroBackdrop';
import { PriorityBadge } from '@/components/PriorityBadge';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { TopicAnalysisItem } from '@/types/planner';

interface TopicCardProps {
  rank: number;
  topic: TopicAnalysisItem;
  onPressManage: (topic: TopicAnalysisItem) => void;
}

export function TopicCard({ rank, topic, onPressManage }: TopicCardProps) {
  const { colors } = useAppTheme();

  const cubeAsset = topic.subjectShortCode
    ? SUBJECT_CUBE_BY_CODE[topic.subjectShortCode.toUpperCase()]
    : undefined;

  const frequencyText =
    topic.frequencyCount === 1
      ? 'Appeared in 1 paper'
      : `Appeared in ${topic.frequencyCount} papers`;

  const questionCount = topic.matchedQuestions?.length ?? 0;

  return (
    <Pressable
      onPress={() => onPressManage(topic)}
      accessibilityRole="button"
      accessibilityLabel={`Inspect or edit ${topic.topicName}`}
      style={({ pressed }) => [
        styles.card,
        CardShadow,
        {
          backgroundColor: colors.card,
          borderColor: colors.borderWarm,
        },
        pressed && styles.cardPressed,
      ]}
    >
      {/* Main Clean Row Inspired by Warm Mockup */}
      <View style={styles.mainRow}>
        <View
          style={[
            styles.iconTile,
            {
              backgroundColor: cubeAsset ? '#1B232E' : colors.lightOrangeSoft,
              borderColor: cubeAsset ? cubeAsset.accent : colors.borderWarm,
            },
          ]}
        >
          {cubeAsset ? (
            <Image
              source={cubeAsset.image}
              contentFit="cover"
              style={styles.cubeThumb}
            />
          ) : (
            <Ionicons name="analytics-outline" size={22} color={colors.orange} />
          )}
        </View>

        <View style={styles.centerInfo}>
          <View style={styles.titleLine}>
            <Text
              style={[styles.topicName, { color: colors.text }]}
              numberOfLines={2}
            >
              {topic.topicName}
            </Text>
          </View>
          <Text
            style={[styles.subInfo, { color: colors.textSecondary }]}
            numberOfLines={1}
          >
            {[
              `#${rank}`,
              topic.subjectShortCode,
              topic.moduleName,
            ]
              .filter(Boolean)
              .join(' • ')}
          </Text>
          <Text style={[styles.freqSub, { color: colors.orange }]}>
            {frequencyText}
            {questionCount > 0 ? ` • ${questionCount} Qs` : ''}
            {topic.isManuallyEdited ? ' • Edited' : ''}
          </Text>
        </View>

        <View style={styles.rightCol}>
          <PriorityBadge priority={topic.priority} />
          <Ionicons
            name="chevron-forward"
            size={16}
            color={colors.textSecondary}
          />
        </View>
      </View>

      {/* Years strip when present */}
      {topic.appearedInYears.length > 0 ? (
        <View style={[styles.metaRow, { borderTopColor: colors.borderWarm }]}>
          <View style={styles.yearsRow}>
            {topic.appearedInYears.slice(0, 5).map((year) => (
              <View
                key={year}
                style={[
                  styles.yearChip,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.borderWarm,
                  },
                ]}
              >
                <Text style={[styles.yearText, { color: colors.textSecondary }]}>
                  {year}
                </Text>
              </View>
            ))}
          </View>
          <Text style={[styles.tapHint, { color: colors.textSecondary }]}>
            Tap to view / edit
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xl,
    padding: Spacing.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  cardPressed: {
    opacity: 0.9,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconTile: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cubeThumb: {
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.28 }, { translateY: -2 }],
  },
  centerInfo: {
    flex: 1,
    gap: 2,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  topicName: {
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 20,
  },
  subInfo: {
    fontSize: 12,
    fontWeight: '500',
  },
  freqSub: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 1,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
  },
  yearsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  yearChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  yearText: {
    fontSize: 11,
    fontWeight: '700',
  },
  tapHint: {
    fontSize: 11,
    fontWeight: '600',
  },
});
