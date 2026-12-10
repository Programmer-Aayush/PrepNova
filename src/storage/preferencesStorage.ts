import AsyncStorage from '@react-native-async-storage/async-storage';

import { ThemeMode } from '@/constants/theme';
import { CURRENT_DATA_VERSION, UserPreferences } from '@/types/planner';

const PREFERENCES_KEY = '@pyq_revision_planner/user_preferences';

const DEFAULT_PREFERENCES: UserPreferences = {
  version: CURRENT_DATA_VERSION,
  studentName: '',
  themeMode: 'system',
};

function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function migrateUserPreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PREFERENCES };
  }

  const obj = raw as Partial<UserPreferences>;
  return {
    version: CURRENT_DATA_VERSION,
    studentName: typeof obj.studentName === 'string' ? obj.studentName : '',
    themeMode: isValidThemeMode(obj.themeMode) ? obj.themeMode : 'system',
    defaultDailyHours:
      obj.defaultDailyHours === 1 ||
      obj.defaultDailyHours === 2 ||
      obj.defaultDailyHours === 3 ||
      obj.defaultDailyHours === 4
        ? obj.defaultDailyHours
        : undefined,
  };
}

export async function loadUserPreferences(): Promise<UserPreferences> {
  try {
    const raw = await AsyncStorage.getItem(PREFERENCES_KEY);
    if (!raw) {
      return { ...DEFAULT_PREFERENCES };
    }
    return migrateUserPreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function saveUserPreferences(
  prefs: UserPreferences
): Promise<UserPreferences> {
  const normalized = migrateUserPreferences(prefs);
  await AsyncStorage.setItem(PREFERENCES_KEY, JSON.stringify(normalized));
  return normalized;
}

export async function updateThemePreference(
  themeMode: ThemeMode
): Promise<UserPreferences> {
  const current = await loadUserPreferences();
  return saveUserPreferences({ ...current, themeMode });
}

export async function updateStudentName(
  studentName: string
): Promise<UserPreferences> {
  const current = await loadUserPreferences();
  return saveUserPreferences({ ...current, studentName: studentName.trim() });
}

export async function resetUserProfilePreferences(
  preserveTheme = true
): Promise<UserPreferences> {
  const current = await loadUserPreferences();
  const next: UserPreferences = {
    version: CURRENT_DATA_VERSION,
    studentName: '',
    themeMode: preserveTheme ? current.themeMode : 'system',
  };
  return saveUserPreferences(next);
}
