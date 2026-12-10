import {
  AcademicProfile,
  PyqDocument,
  Subject,
  SubjectMaterialStatus,
  SyllabusDocument,
  TopicAnalysisResult,
} from '@/types/planner';

export interface AcademicPresetDefinition {
  id: string;
  label: string;
  courseName: string;
  branch: string;
  academicYear: string;
  semester: string;
  description: string;
  defaultSubjects: { shortCode: string; name: string }[];
}

export const ENGINEERING_SEM1_PRESET_ID = 'fe_sem_1';

export const ENGINEERING_SEM1_SUBJECTS: { shortCode: string; name: string }[] = [
  { shortCode: 'AM1', name: 'Applied Mathematics 1' },
  { shortCode: 'AP1', name: 'Applied Physics 1' },
  { shortCode: 'AC1', name: 'Applied Chemistry 1' },
  { shortCode: 'EM', name: 'Engineering Mechanics' },
  { shortCode: 'BEE', name: 'Basic Electrical and Electronics' },
  { shortCode: 'PCE', name: 'Professional Communication and Ethics' },
];

export const ACADEMIC_PRESETS: AcademicPresetDefinition[] = [
  {
    id: ENGINEERING_SEM1_PRESET_ID,
    label: 'First Year Engineering – Semester 1',
    courseName: 'First Year Engineering',
    branch: 'Common Engineering',
    academicYear: 'First Year',
    semester: 'Semester 1',
    description: 'Includes AM1, AP1, AC1, EM, BEE, and PCE ready to use.',
    defaultSubjects: ENGINEERING_SEM1_SUBJECTS,
  },
  {
    id: 'fe_sem_2',
    label: 'First Year Engineering – Semester 2',
    courseName: 'First Year Engineering',
    branch: 'Common Engineering',
    academicYear: 'First Year',
    semester: 'Semester 2',
    description: 'Blank Semester 2 engineering profile ready for your subjects.',
    defaultSubjects: [],
  },
  {
    id: 'comp_sem_3',
    label: 'Computer Engineering – Semester 3',
    courseName: 'Computer Engineering',
    branch: 'Computer Science & Engineering',
    academicYear: 'Second Year',
    semester: 'Semester 3',
    description: 'Flexible Computer Engineering Semester 3 profile.',
    defaultSubjects: [],
  },
  {
    id: 'mech_sem_4',
    label: 'Mechanical Engineering – Semester 4',
    courseName: 'Mechanical Engineering',
    branch: 'Mechanical Engineering',
    academicYear: 'Second Year',
    semester: 'Semester 4',
    description: 'Flexible Mechanical Engineering Semester 4 profile.',
    defaultSubjects: [],
  },
  {
    id: 'bsc_sem_1',
    label: 'BSc – Semester 1',
    courseName: 'BSc',
    branch: 'Science',
    academicYear: 'First Year',
    semester: 'Semester 1',
    description: 'Bachelor of Science Semester 1 custom subject workspace.',
    defaultSubjects: [],
  },
  {
    id: 'bcom_sem_1',
    label: 'BCom – Semester 1',
    courseName: 'BCom',
    branch: 'Commerce',
    academicYear: 'First Year',
    semester: 'Semester 1',
    description: 'Bachelor of Commerce Semester 1 custom subject workspace.',
    defaultSubjects: [],
  },
];

let idSeq = 1;

export function createUniqueId(prefix: string): string {
  idSeq += 1;
  return `${prefix}_${Date.now()}_${idSeq}`;
}

export function createProfileFromPreset(
  preset: AcademicPresetDefinition
): { profile: AcademicProfile; subjects: Subject[] } {
  const now = new Date().toISOString();
  const profileId = createUniqueId('profile');

  const profile: AcademicProfile = {
    id: profileId,
    courseName: preset.courseName,
    branch: preset.branch,
    academicYear: preset.academicYear,
    semester: preset.semester,
    presetId: preset.id,
    createdAt: now,
  };

  const subjects: Subject[] = preset.defaultSubjects.map((item, idx) => ({
    id: `${profileId}_subj_${item.shortCode.toLowerCase()}_${idx}`,
    profileId,
    shortCode: item.shortCode,
    name: item.name,
    academicYear: preset.academicYear,
    semester: preset.semester,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  }));

  return { profile, subjects };
}

export function createCustomProfile(input: {
  courseName: string;
  branch: string;
  academicYear: string;
  semester: string;
}): AcademicProfile {
  return {
    id: createUniqueId('profile'),
    courseName: input.courseName.trim(),
    branch: input.branch.trim(),
    academicYear: input.academicYear.trim(),
    semester: input.semester.trim(),
    createdAt: new Date().toISOString(),
  };
}

export function createSubjectRecord(input: {
  profileId: string;
  shortCode: string;
  name: string;
  academicYear: string;
  semester: string;
}): Subject {
  const now = new Date().toISOString();
  return {
    id: createUniqueId('subj'),
    profileId: input.profileId,
    shortCode: input.shortCode.trim().toUpperCase(),
    name: input.name.trim(),
    academicYear: input.academicYear.trim(),
    semester: input.semester.trim(),
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
}

export function computeSubjectMaterialStatus(params: {
  syllabusDoc?: SyllabusDocument | null;
  pyqDocs: PyqDocument[];
  topicsResult?: TopicAnalysisResult | null;
}): SubjectMaterialStatus {
  const hasSyllabus = Boolean(
    params.syllabusDoc &&
      (params.syllabusDoc.extractedText.trim().length > 0 ||
        params.syllabusDoc.localFileUri.length > 0)
  );
  const hasPyqs = params.pyqDocs.some(
    (doc) =>
      doc.extractedText.trim().length > 0 || doc.localFileUri.length > 0
  );
  const hasAnalysis = Boolean(
    params.topicsResult && params.topicsResult.topics.length > 0
  );

  if (hasAnalysis && hasSyllabus && hasPyqs) {
    return 'Analysis Completed';
  }
  if (hasSyllabus && hasPyqs) {
    return 'All Materials Ready';
  }
  if (hasSyllabus) {
    return 'Syllabus Uploaded';
  }
  if (hasPyqs) {
    return 'PYQs Uploaded';
  }
  return 'No Materials Added';
}
