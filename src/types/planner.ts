import { ThemeMode } from '@/constants/theme';

export const CURRENT_DATA_VERSION = 4;
export const BACKUP_FORMAT_VERSION = 3;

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

export type PdfClassification = 'digital' | 'scanned' | 'hybrid' | 'manual';

export type AnalysisMode =
  | 'pyq_only'
  | 'subject_syllabus_pyq'
  | 'combined_syllabus_pyq';

export type SyllabusSourceType =
  | 'subject_pdf'
  | 'combined_syllabus'
  | 'manual'
  | 'skipped';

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
  documentHash?: string;
  pdfClassification?: PdfClassification;
  sourceType?: SyllabusSourceType;
  isSkipped?: boolean;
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
  documentHash?: string;
  pdfClassification?: PdfClassification;
  analysisStatus?:
    | 'not_analyzed'
    | 'analyzing'
    | 'ai_completed'
    | 'local_fallback'
    | 'failed';
  lastAnalyzedAt?: string;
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

export interface TopicPageReference {
  paperId: string;
  examYear: string;
  pageNumber: number;
  questionNumber?: string;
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
  priorityReason?: string;
  trendLabel?: string;
  matchedQuestions: TopicMatchedQuestion[];
  supportingQuestionIds?: string[];
  pageReferences?: TopicPageReference[];
  relatedKeywords: string[];
  confidence?: ConfidenceLevel;
  isManuallyEdited?: boolean;
  analysisSource?: 'gemini' | 'local_fallback';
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
  aiConsentAccepted?: boolean;
  aiConsentAcceptedAt?: string;
  aiBackendUrl?: string;
  aiClientToken?: string;
  aiClientId?: string;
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

export type QuestionCategory =
  | 'Theory'
  | 'Numerical'
  | 'Derivation'
  | 'Diagram-based'
  | 'Circuit-based'
  | 'Graph-based'
  | 'Chemical structure or reaction-based'
  | 'Case study'
  | 'Short answer'
  | 'Long answer'
  | 'Multi-step problems';

export interface ExtractedPyqQuestion {
  id: string;
  subjectId: string;
  paperId: string;
  examYear: string;
  pageNumber: number;
  questionNumber: string;
  questionText: string;
  relatedTopic: string;
  moduleName: string;
  categories: QuestionCategory[];
  difficulty: 'Easy' | 'Medium' | 'Hard';
  marks?: string;
  hasVisualContent: boolean;
  diagramDescription?: string;
  formulasOrConcepts: string[];
  extractionConfidence: ConfidenceLevel;
}

export interface RepeatedQuestionGroup {
  id: string;
  canonicalQuestion: string;
  topicName: string;
  occurrences: {
    paperId: string;
    examYear: string;
    pageNumber: number;
    questionNumber: string;
    questionExcerpt: string;
  }[];
  explanation: string;
}

export interface NumericalPatternItem {
  id: string;
  patternTitle: string;
  topicName: string;
  formulaOrMethod: string;
  typicalSteps: string[];
  occurrences: {
    paperId: string;
    examYear: string;
    pageNumber: number;
    questionNumber: string;
  }[];
}

export interface DiagramQuestionItem {
  id: string;
  paperId: string;
  examYear: string;
  pageNumber: number;
  questionNumber: string;
  visualType: string;
  diagramDescription: string;
  relatedTopic: string;
  keyElementsOrLabels: string[];
}

export interface ImportantPatternGroup {
  category:
    | 'Numerical Patterns'
    | 'Important Derivations'
    | 'Frequently Tested Theory'
    | 'Diagram-Based Problems'
    | 'Application & Case Studies';
  items: {
    title: string;
    topicName: string;
    evidenceCount: number;
    years: string[];
    pageRefs: string[];
  }[];
}

export interface SuggestedPreparationPlan {
  topicsToStudyFirst: string[];
  questionsToPractice: string[];
  diagramsToUnderstand: string[];
  weakAreasToRevise: string[];
  limitedEvidenceTopics: string[];
  disclaimer: string;
}

export interface SubjectAiAnalysisResult {
  subjectId: string;
  subjectShortCode: string;
  subjectName: string;
  provider: 'gemini' | 'local_fallback';
  modelName: string;
  cached: boolean;
  cacheKey: string;
  analyzedAt: string;
  papersAnalyzed: number;
  examYears: string[];
  totalQuestionsIdentified: number;
  repeatedConceptsCount: number;
  diagramQuestionsCount: number;
  analysisMode: AnalysisMode;
  hasSyllabusContext: boolean;
  scannedVisualFallbackUsed: boolean;
  topics: TopicAnalysisItem[];
  questions: ExtractedPyqQuestion[];
  exactRepeatedQuestions: RepeatedQuestionGroup[];
  conceptualRepetitions: RepeatedQuestionGroup[];
  numericalPatterns: NumericalPatternItem[];
  diagramQuestions: DiagramQuestionItem[];
  importantPatterns: ImportantPatternGroup[];
  suggestedPreparation: SuggestedPreparationPlan;
  warnings: string[];
}

export type SubjectAiAnalysesMap = Record<string, SubjectAiAnalysisResult>;

export interface CombinedSyllabusMappingItem {
  subjectId: string;
  shortCode: string;
  subjectName: string;
  extractedSyllabusText: string;
  modulesDetected: string[];
  confidence: ConfidenceLevel;
  pageNumbers: number[];
  applied?: boolean;
}

export interface CombinedSyllabusDocument {
  id: string;
  profileId: string;
  originalFileName: string;
  localFileUri: string;
  documentHash?: string;
  extractedFullText: string;
  extractionStatus: ExtractionStatus;
  fileSize: number;
  pageCount?: number;
  mappings: CombinedSyllabusMappingItem[];
  unassignedSections: string[];
  uploadedAt: string;
  updatedAt: string;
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
  subjectAiAnalyses: SubjectAiAnalysesMap;
  combinedSyllabi: CombinedSyllabusDocument[];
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
