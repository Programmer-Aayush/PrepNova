import AsyncStorage from '@react-native-async-storage/async-storage';

import { ThemeMode } from '@/constants/theme';
import { CURRENT_DATA_VERSION, UserPreferences } from '@/types/planner';

const PREFERENCES_KEY = '@pyq_revision_planner/user_preferences';

const DEFAULT_PREFERENCES: UserPreferences = {
  version: CURRENT_DATA_VERSION,
  studentName: '',
  themeMode: 'system',
  aiConsentAccepted: false,
  aiBackendUrl: 'http://localhost:8787',
  aiClientToken: '',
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
    aiConsentAccepted: Boolean(obj.aiConsentAccepted),
    aiConsentAcceptedAt:
      typeof obj.aiConsentAcceptedAt === 'string'
        ? obj.aiConsentAcceptedAt
        : undefined,
    aiBackendUrl:
      typeof obj.aiBackendUrl === 'string' && obj.aiBackendUrl.trim()
        ? obj.aiBackendUrl.trim()
        : 'http://localhost:8787',
    aiClientToken:
      typeof obj.aiClientToken === 'string' ? obj.aiClientToken.trim() : '',
    aiClientId:
      typeof obj.aiClientId === 'string' && obj.aiClientId.trim()
        ? obj.aiClientId.trim()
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

export async function updateAiPreferences(updates: {
  aiConsentAccepted?: boolean;
  aiConsentAcceptedAt?: string;
  aiBackendUrl?: string;
  aiClientToken?: string;
  aiClientId?: string;
}): Promise<UserPreferences> {
  const current = await loadUserPreferences();
  return saveUserPreferences({
    ...current,
    ...(updates.aiConsentAccepted !== undefined
      ? { aiConsentAccepted: updates.aiConsentAccepted }
      : {}),
    ...(updates.aiConsentAcceptedAt !== undefined
      ? { aiConsentAcceptedAt: updates.aiConsentAcceptedAt }
      : {}),
    ...(updates.aiBackendUrl !== undefined
      ? { aiBackendUrl: updates.aiBackendUrl.trim() || 'http://localhost:8787' }
      : {}),
    ...(updates.aiClientToken !== undefined
      ? { aiClientToken: updates.aiClientToken.trim() }
      : {}),
    ...(updates.aiClientId !== undefined
      ? { aiClientId: updates.aiClientId.trim() }
      : {}),
  });
}

export async function ensureAiClientId(): Promise<string> {
  const current = await loadUserPreferences();
  if (current.aiClientId) {
    return current.aiClientId;
  }
  const generated = `stu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  await saveUserPreferences({ ...current, aiClientId: generated });
  return generated;
}

export async function resetUserProfilePreferences(
  preserveTheme = true
): Promise<UserPreferences> {
  const current = await loadUserPreferences();
  const next: UserPreferences = {
    version: CURRENT_DATA_VERSION,
    studentName: '',
    themeMode: preserveTheme ? current.themeMode : 'system',
    aiConsentAccepted: false,
    aiBackendUrl: current.aiBackendUrl || 'http://localhost:8787',
    aiClientToken: current.aiClientToken || '',
    aiClientId: current.aiClientId,
  };
  return saveUserPreferences(next);
}
