import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/PrimaryButton';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/ThemeContext';
import { setOnboardingCompleted } from '@/storage/materialsStorage';

const HIGHLIGHTS = [
  {
    icon: 'library-outline' as const,
    title: 'Organize Syllabus & Past Papers',
    subtitle:
      'Keep your course syllabus and previous year papers in one clean workspace.',
  },
  {
    icon: 'sparkles-outline' as const,
    title: 'Find Top Repeated Topics',
    subtitle:
      'Spot high-weightage and frequently repeated exam topics automatically.',
  },
  {
    icon: 'calendar-outline' as const,
    title: 'Follow a Daily Revision Plan',
    subtitle:
      'Turn exam trends into a realistic day-by-day study schedule up to exam day.',
  },
];

export function OnboardingScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [submitting, setSubmitting] = useState(false);

  const handleGetStarted = async () => {
    try {
      setSubmitting(true);
      await setOnboardingCompleted(true);
      router.replace('/(tabs)');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View
            style={[
              styles.logoBadge,
              { backgroundColor: colors.lightOrange },
            ]}
          >
            <Ionicons name="school-outline" size={40} color={colors.orange} />
          </View>
          <View
            style={[
              styles.tagPill,
              { backgroundColor: colors.lightOrangeSoft },
            ]}
          >
            <Text style={[styles.tagText, { color: colors.orange }]}>
              STUDENT EXAM PREP
            </Text>
          </View>
          <Text style={[styles.title, { color: colors.text }]}>
            PYQ Revision Planner
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Prepare smarter for upcoming exams by organizing your syllabus and
            previous year question papers in minutes.
          </Text>
        </View>

        <View style={styles.cardsList}>
          {HIGHLIGHTS.map((item) => (
            <View
              key={item.title}
              style={[
                styles.highlightCard,
                CardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderWarm,
                },
              ]}
            >
              <View
                style={[
                  styles.highlightIcon,
                  { backgroundColor: colors.lightOrangeSoft },
                ]}
              >
                <Ionicons name={item.icon} size={22} color={colors.orange} />
              </View>
              <View style={styles.highlightBody}>
                <Text style={[styles.highlightTitle, { color: colors.text }]}>
                  {item.title}
                </Text>
                <Text
                  style={[
                    styles.highlightSubtitle,
                    { color: colors.textSecondary },
                  ]}
                >
                  {item.subtitle}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={[styles.footer, { backgroundColor: colors.background }]}>
        <PrimaryButton
          label="Get Started"
          icon="arrow-forward"
          onPress={handleGetStarted}
          loading={submitting}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xxl,
    paddingBottom: Spacing.xl,
    justifyContent: 'center',
    gap: Spacing.xl,
  },
  hero: {
    alignItems: 'center',
    gap: Spacing.md,
  },
  logoBadge: {
    width: 84,
    height: 84,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  cardsList: {
    gap: Spacing.md,
  },
  highlightCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  highlightIcon: {
    width: 42,
    height: 42,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightBody: {
    flex: 1,
    gap: 3,
  },
  highlightTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  highlightSubtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  footer: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xl,
    paddingTop: Spacing.sm,
  },
});
