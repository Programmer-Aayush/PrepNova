import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  AcademicProfile,
  AcademicStoreState,
  CURRENT_DATA_VERSION,
  CombinedSyllabusDocument,
  PyqDocument,
  Subject,
  SubjectAiAnalysesMap,
  SubjectTopicsMap,
  SyllabusDocument,
  UnassignedMaterials,
} from '@/types/planner';

const ACADEMIC_STATE_KEY = '@pyq_revision_planner/academic_state';

export function createEmptyAcademicState(): AcademicStoreState {
  return {
    version: CURRENT_DATA_VERSION,
    migrationCompleted: false,
    profiles: [],
    activeProfileId: null,
    subjects: [],
    syllabusDocs: [],
    pyqDocs: [],
    subjectTopics: {},
    subjectAiAnalyses: {},
    combinedSyllabi: [],
    unassigned: null,
  };
}

export function migrateAcademicStoreState(raw: unknown): AcademicStoreState {
  if (!raw || typeof raw !== 'object') {
    return createEmptyAcademicState();
  }

  const obj = raw as Partial<AcademicStoreState>;
  const profiles: AcademicProfile[] = Array.isArray(obj.profiles)
    ? obj.profiles.filter(
        (p): p is AcademicProfile =>
          Boolean(p && typeof p === 'object' && typeof p.id === 'string')
      )
    : [];

  const subjects: Subject[] = Array.isArray(obj.subjects)
    ? obj.subjects.filter(
        (s): s is Subject =>
          Boolean(s && typeof s === 'object' && typeof s.id === 'string')
      )
    : [];

  const syllabusDocs: SyllabusDocument[] = Array.isArray(obj.syllabusDocs)
    ? obj.syllabusDocs.filter(
        (d): d is SyllabusDocument =>
          Boolean(d && typeof d === 'object' && typeof d.id === 'string')
      )
    : [];

  const pyqDocs: PyqDocument[] = Array.isArray(obj.pyqDocs)
    ? obj.pyqDocs.filter(
        (d): d is PyqDocument =>
          Boolean(d && typeof d === 'object' && typeof d.id === 'string')
      )
    : [];

  const subjectTopics: SubjectTopicsMap =
    obj.subjectTopics && typeof obj.subjectTopics === 'object'
      ? obj.subjectTopics
      : {};

  const subjectAiAnalyses: SubjectAiAnalysesMap =
    obj.subjectAiAnalyses && typeof obj.subjectAiAnalyses === 'object'
      ? obj.subjectAiAnalyses
      : {};

  const combinedSyllabi: CombinedSyllabusDocument[] = Array.isArray(
    obj.combinedSyllabi
  )
    ? obj.combinedSyllabi.filter(
        (c): c is CombinedSyllabusDocument =>
          Boolean(c && typeof c === 'object' && typeof c.id === 'string')
      )
    : [];

  const unassigned: UnassignedMaterials | null =
    obj.unassigned && typeof obj.unassigned === 'object'
      ? {
          syllabusText:
            typeof obj.unassigned.syllabusText === 'string'
              ? obj.unassigned.syllabusText
              : null,
          pyqs: Array.isArray(obj.unassigned.pyqs) ? obj.unassigned.pyqs : [],
          migratedAt:
            typeof obj.unassigned.migratedAt === 'string'
              ? obj.unassigned.migratedAt
              : new Date().toISOString(),
        }
      : null;

  const activeProfileId =
    typeof obj.activeProfileId === 'string' &&
    profiles.some((p) => p.id === obj.activeProfileId)
      ? obj.activeProfileId
      : profiles[0]?.id ?? null;

  return {
    version: CURRENT_DATA_VERSION,
    migrationCompleted: Boolean(obj.migrationCompleted),
    profiles,
    activeProfileId,
    subjects,
    syllabusDocs,
    pyqDocs,
    subjectTopics,
    subjectAiAnalyses,
    combinedSyllabi,
    unassigned,
  };
}

export async function loadAcademicState(): Promise<AcademicStoreState> {
  try {
    const raw = await AsyncStorage.getItem(ACADEMIC_STATE_KEY);
    if (!raw) {
      return createEmptyAcademicState();
    }
    return migrateAcademicStoreState(JSON.parse(raw));
  } catch {
    return createEmptyAcademicState();
  }
}

export async function saveAcademicState(
  state: AcademicStoreState
): Promise<AcademicStoreState> {
  const normalized: AcademicStoreState = {
    ...state,
    version: CURRENT_DATA_VERSION,
  };
  await AsyncStorage.setItem(ACADEMIC_STATE_KEY, JSON.stringify(normalized));
  return normalized;
}

export async function clearAcademicState(): Promise<void> {
  await AsyncStorage.removeItem(ACADEMIC_STATE_KEY);
}
