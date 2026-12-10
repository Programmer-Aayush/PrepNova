import { ThemeMode } from '@/constants/theme';

export const CURRENT_DATA_VERSION = 3;
export const BACKUP_FORMAT_VERSION = 2;

export interface PyqPaper {
  id: string;
  title: string;
  content: string;
}

export interface StudyMaterials {
  version?: number;
  syllabus: string;
  pyqs: PyqPaper[];
  updatedAt: string;
}

export interface PyqFieldError {
  title?: string;
  content?: string;
}

export interface MaterialsValidationResult {
  isValid: boolean;
  syllabusError?: string;
  pyqCountError?: string;
  pyqErrors: Record<string, PyqFieldError>;
  summaryMessage?: string;
}

export type ExtractionStatus =
  | 'manual_entry'
  | 'pdf_selected'
  | 'extracting_text'
  | 'ocr_processing'
  | 'extraction_completed'
  | 'needs_manual_review'
  | 'extraction_failed';

export const EXTRACTION_STATUS_LABELS: Record<ExtractionStatus, string> = {
  manual_entry: 'Manual Text',
  pdf_selected: 'PDF Selected',
  extracting_text: 'Extracting Text',
  ocr_processing: 'OCR Processing',
  extraction_completed: 'Extraction Completed',
  needs_manual_review: 'Needs Manual Review',
  extraction_failed: 'Extraction Failed',
};

export interface AcademicProfile {
  id: string;
  courseName: string;
  branch: string;
  academicYear: string;
  semester: string;
  presetId?: string;
  createdAt: string;
}

export type SubjectArchiveStatus = 'active' | 'archived';

export type SubjectMaterialStatus =
  | 'No Materials Added'
  | 'Syllabus Uploaded'
  | 'PYQs Uploaded'
  | 'All Materials Ready'
  | 'Analysis Completed';

export interface Subject {
  id: string;
  profileId: string;
  shortCode: string;
  name: string;
  academicYear: string;
  semester: string;
  status: SubjectArchiveStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SyllabusDocument {
  id: string;
  subjectId: string;
  originalFileName: string;
  localFileUri: string;
  extractedText: string;
  extractionStatus: ExtractionStatus;
  extractionMessage?: string;
  fileSize: number;
  pageCount?: number;
  uploadedAt: string;
  updatedAt: string;
}

export interface PyqDocument {
  id: string;
  subjectId: string;
  examYear: string;
  paperTitle: string;
  originalFileName: string;
  localFileUri: string;
  extractedText: string;
  extractionStatus: ExtractionStatus;
  extractionMessage?: string;
  fileSize: number;
  pageCount?: number;
  uploadedAt: string;
  updatedAt: string;
}

export interface UnassignedPyqRecord {
  id: string;
  examYear: string;
  title: string;
  content: string;
}

export interface UnassignedMaterials {
  syllabusText: string | null;
  pyqs: UnassignedPyqRecord[];
  migratedAt: string;
}

export type TopicPriority = 'High' | 'Medium' | 'Low';

export type TopicPriorityFilter = 'All' | TopicPriority;

export interface TopicMatchedQuestion {
  id: string;
  pyqId: string;
  pyqTitle: string;
  yearLabel: string;
  questionText: string;
}

export interface TopicAnalysisItem {
  id: string;
  subjectId?: string;
  subjectShortCode?: string;
  topicName: string;
  originalTopicName?: string;
  moduleName: string;
  frequencyCount: number;
  appearedInYears: string[];
  priority: TopicPriority;
  matchedQuestions: TopicMatchedQuestion[];
  relatedKeywords: string[];
  confidence?: ConfidenceLevel;
  isManuallyEdited?: boolean;
}

export interface TopicAnalysisResult {
  version?: number;
  topics: TopicAnalysisItem[];
  analyzedAt: string;
  materialsUpdatedAt?: string;
  totalPyqsAnalyzed: number;
  providerName: string;
}

export type SubjectTopicsMap = Record<string, TopicAnalysisResult>;

export type DailyStudyHours = 1 | 2 | 3 | 4;

export type ConfidenceLevel = 'Low' | 'Medium' | 'High';

export type RevisionTaskType =
  | 'Learn'
  | 'Revise'
  | 'Solve PYQs'
  | 'Practice weak areas'
  | 'Mock test / final revision';

export interface PlanSetupInput {
  examDate: string; // YYYY-MM-DD
  dailyHours: DailyStudyHours;
  topicConfidence: Record<string, ConfidenceLevel>;
  unavailableDates: string[]; // YYYY-MM-DD[]
  selectedSubjectIds?: string[];
}

export interface RevisionPlanDay {
  id: string;
  dayNumber: number;
  date: string; // YYYY-MM-DD
  subjectId?: string;
  subjectShortCode?: string;
  topicIds: string[];
  topics: string[];
  taskType: RevisionTaskType;
  estimatedMinutes: number;
  completed: boolean;
  isBufferDay?: boolean;
}

export interface RevisionPlan {
  version?: number;
  setup: PlanSetupInput;
  days: RevisionPlanDay[];
  createdAt: string;
  updatedAt: string;
}

export interface PlanSetupValidationResult {
  isValid: boolean;
  examDateError?: string;
  availabilityError?: string;
  subjectError?: string;
  summaryMessage?: string;
}

export interface UserPreferences {
  version?: number;
  studentName: string;
  themeMode: ThemeMode;
  defaultDailyHours?: DailyStudyHours;
}

export interface ProgressSnapshot {
  hasPlan: boolean;
  completionPercent: number;
  completedTasks: number;
  pendingTasks: number;
  missedTasks: number;
  totalTasks: number;
  totalTopics: number;
  completedTopics: number;
  remainingTopics: number;
  highPriorityTopics: number;
  totalStudyHoursCompleted: number;
  totalStudyHoursPlanned: number;
  recentProgressBars: {
    label: string;
    date: string;
    completed: boolean;
    missed: boolean;
    hours: number;
  }[];
}

export interface AcademicStoreState {
  version: number;
  migrationCompleted: boolean;
  profiles: AcademicProfile[];
  activeProfileId: string | null;
  subjects: Subject[];
  syllabusDocs: SyllabusDocument[];
  pyqDocs: PyqDocument[];
  subjectTopics: SubjectTopicsMap;
  unassigned: UnassignedMaterials | null;
}

export interface AppBackupPayload {
  backupVersion: number;
  app: 'pyq-revision-planner';
  exportedAt: string;
  dataVersion: number;
  materials: StudyMaterials | null;
  topicAnalysis: TopicAnalysisResult | null;
  revisionPlan: RevisionPlan | null;
  preferences: UserPreferences;
  academicState?: AcademicStoreState;
  embeddedPdfPaths?: string[];
}
