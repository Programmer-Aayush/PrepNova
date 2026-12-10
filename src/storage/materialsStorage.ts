import AsyncStorage from '@react-native-async-storage/async-storage';

import { CURRENT_DATA_VERSION, PyqPaper, StudyMaterials } from '@/types/planner';

const STORAGE_KEYS = {
  STUDY_MATERIALS: '@pyq_revision_planner/study_materials',
  ONBOARDING_COMPLETED: '@pyq_revision_planner/onboarding_completed',
} as const;

export function migrateStudyMaterials(raw: unknown): StudyMaterials | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const parsed = raw as Partial<StudyMaterials>;
  if (typeof parsed.syllabus !== 'string' || !Array.isArray(parsed.pyqs)) {
    return null;
  }

  const pyqs: PyqPaper[] = parsed.pyqs
    .filter((item): item is PyqPaper => Boolean(item && typeof item === 'object'))
    .map((item, idx) => ({
      id:
        typeof item.id === 'string' && item.id.trim().length > 0
          ? item.id
          : `pyq_migrated_${idx}`,
      title: typeof item.title === 'string' ? item.title : '',
      content: typeof item.content === 'string' ? item.content : '',
    }));

  return {
    version: CURRENT_DATA_VERSION,
    syllabus: parsed.syllabus,
    pyqs,
    updatedAt:
      typeof parsed.updatedAt === 'string' && parsed.updatedAt
        ? parsed.updatedAt
        : new Date().toISOString(),
  };
}

export async function loadStudyMaterials(): Promise<StudyMaterials | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.STUDY_MATERIALS);
    if (!raw) {
      return null;
    }
    return migrateStudyMaterials(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function saveStudyMaterials(materials: StudyMaterials): Promise<void> {
  const payload: StudyMaterials = {
    ...materials,
    version: CURRENT_DATA_VERSION,
  };
  await AsyncStorage.setItem(STORAGE_KEYS.STUDY_MATERIALS, JSON.stringify(payload));
}

export async function clearStudyMaterials(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEYS.STUDY_MATERIALS);
}

export async function getOnboardingCompleted(): Promise<boolean> {
  try {
    const value = await AsyncStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED);
    return value === 'true';
  } catch {
    return false;
  }
}

export async function setOnboardingCompleted(completed: boolean): Promise<void> {
  await AsyncStorage.setItem(
    STORAGE_KEYS.ONBOARDING_COMPLETED,
    completed ? 'true' : 'false'
  );
}
