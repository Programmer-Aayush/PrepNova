import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/context/ThemeContext';
import { getOnboardingCompleted } from '@/storage/materialsStorage';

export default function EntryRoute() {
  const { colors, themeReady } = useAppTheme();
  const [ready, setReady] = useState(false);
  const [hasOnboarded, setHasOnboarded] = useState(false);

  useEffect(() => {
    let active = true;
    getOnboardingCompleted()
      .then((completed) => {
        if (active) {
          setHasOnboarded(completed);
          setReady(true);
        }
      })
      .catch(() => {
        if (active) {
          setHasOnboarded(false);
          setReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  if (!ready || !themeReady) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.orange} />
      </View>
    );
  }

  return <Redirect href={hasOnboarded ? '/(tabs)' : '/onboarding'} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
