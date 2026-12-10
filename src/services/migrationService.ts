import {
  ACADEMIC_PRESETS,
  createProfileFromPreset,
  ENGINEERING_SEM1_PRESET_ID,
} from '@/services/academicPresetService';
import {
  loadAcademicState,
  saveAcademicState,
} from '@/storage/academicStorage';
import { loadStudyMaterials } from '@/storage/materialsStorage';
import {
  AcademicStoreState,
  UnassignedMaterials,
  UnassignedPyqRecord,
} from '@/types/planner';

function extractYearFromTitle(title: string): string {
  const match = title.match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : '';
}

export async function ensureAcademicWorkspaceInitialized(): Promise<AcademicStoreState> {
  const state = await loadAcademicState();
  let changed = false;

  if (state.profiles.length === 0) {
    const defaultPreset =
      ACADEMIC_PRESETS.find((p) => p.id === ENGINEERING_SEM1_PRESET_ID) ??
      ACADEMIC_PRESETS[0];
    const { profile, subjects } = createProfileFromPreset(defaultPreset);
    state.profiles = [profile];
    state.activeProfileId = profile.id;
    state.subjects = subjects;
    changed = true;
  }

  if (!state.migrationCompleted) {
    const legacyMaterials = await loadStudyMaterials();
    if (
      legacyMaterials &&
      (legacyMaterials.syllabus.trim().length > 0 ||
        legacyMaterials.pyqs.length > 0) &&
      !state.unassigned
    ) {
      const pyqs: UnassignedPyqRecord[] = legacyMaterials.pyqs.map((p) => ({
        id: p.id,
        examYear: extractYearFromTitle(p.title),
        title: p.title,
        content: p.content,
      }));

      const unassigned: UnassignedMaterials = {
        syllabusText: legacyMaterials.syllabus.trim()
          ? legacyMaterials.syllabus
          : null,
        pyqs,
        migratedAt: new Date().toISOString(),
      };
      state.unassigned = unassigned;
    }

    state.migrationCompleted = true;
    changed = true;
  }

  if (changed) {
    return saveAcademicState(state);
  }

  return state;
}
