import * as SystemUI from 'expo-system-ui';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useColorScheme } from 'react-native';

import {
  DarkColors,
  LightColors,
  ThemeColors,
  ThemeMode,
} from '@/constants/theme';
import {
  loadUserPreferences,
  updateThemePreference,
} from '@/storage/preferencesStorage';

interface ThemeContextValue {
  themeMode: ThemeMode;
  resolvedScheme: 'light' | 'dark';
  isDark: boolean;
  colors: ThemeColors;
  themeReady: boolean;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue>({
  themeMode: 'system',
  resolvedScheme: 'light',
  isDark: false,
  colors: LightColors,
  themeReady: false,
  setThemeMode: async () => {},
});

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const [themeReady, setThemeReady] = useState(false);

  useEffect(() => {
    let active = true;

    loadUserPreferences()
      .then((prefs) => {
        if (active) {
          setThemeModeState(prefs.themeMode);
          setThemeReady(true);
        }
      })
      .catch(() => {
        if (active) {
          setThemeReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const resolvedScheme: 'light' | 'dark' =
    themeMode === 'system'
      ? systemScheme === 'dark'
        ? 'dark'
        : 'light'
      : themeMode;

  const isDark = resolvedScheme === 'dark';
  const colors = isDark ? DarkColors : LightColors;

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  const setThemeMode = useCallback(async (mode: ThemeMode) => {
    setThemeModeState(mode);
    try {
      await updateThemePreference(mode);
    } catch {
      // Keep UI responsive even if AsyncStorage write fails transiently.
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeMode,
      resolvedScheme,
      isDark,
      colors,
      themeReady,
      setThemeMode,
    }),
    [themeMode, resolvedScheme, isDark, colors, themeReady, setThemeMode]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useAppTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
