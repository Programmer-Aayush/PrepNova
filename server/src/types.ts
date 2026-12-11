export type AnalysisMode =
  | 'pyq_only'
  | 'subject_syllabus_pyq'
  | 'combined_syllabus_pyq';

export type PdfClassification = 'digital' | 'scanned' | 'hybrid';

export type TopicPriority = 'High' | 'Medium' | 'Low';

export type ConfidenceLevel = 'High' | 'Medium' | 'Low';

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

export type PriorityTrendLabel =
  | 'Very Frequently Repeated'
  | 'Frequently Tested'
  | 'Repeated Concept'
  | 'Important Numerical Pattern'
  | 'Limited Historical Evidence';

export interface PyqPaperInputMeta {
  paperId: string;
  examYear: string;
  paperTitle: string;
  originalFileName?: string;
  manualOrExtractedText?: string;
  fieldName?: string;
}

export interface InspectedPdfPage {
  pageNumber: number;
  extractedText: string;
  textLength: number;
  hasVisualContent: boolean;
}

export interface PreparedPdfDocument {
  paperId: string;
  originalFileName: string;
  documentHash: string;
  byteSize: number;
  pageCount: number;
  classification: PdfClassification;
  pages: InspectedPdfPage[];
  combinedExtractedText: string;
}

export interface RenderedPageImage {
  pageNumber: number;
  mimeType: 'image/png';
  base64Data: string;
}

export interface ExtractedQuestion {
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

export interface TopicPageReference {
  paperId: string;
  examYear: string;
  pageNumber: number;
  questionNumber?: string;
}

export interface AnalyzedTopicOutput {
  id: string;
  topicName: string;
  moduleName: string;
  frequencyCount: number;
  appearedInYears: string[];
  papersAnalyzedCount: number;
  priority: TopicPriority;
  priorityReason: string;
  trendLabel: PriorityTrendLabel;
  relatedKeywords: string[];
  supportingQuestionIds: string[];
  pageReferences: TopicPageReference[];
  hasLimitedEvidence?: boolean;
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

export interface AnalysisSummaryStats {
  subjectId: string;
  subjectShortCode: string;
  subjectName: string;
  papersAnalyzed: number;
  examYears: string[];
  totalQuestionsIdentified: number;
  repeatedConceptsCount: number;
  diagramQuestionsCount: number;
  analysisMode: AnalysisMode;
  hasSyllabusContext: boolean;
  scannedVisualFallbackUsed: boolean;
}

export interface StructuredPyqAnalysisResponse {
  provider: 'gemini';
  modelName: string;
  cached: boolean;
  cacheKey: string;
  analyzedAt: string;
  summary: AnalysisSummaryStats;
  topics: AnalyzedTopicOutput[];
  questions: ExtractedQuestion[];
  exactRepeatedQuestions: RepeatedQuestionGroup[];
  conceptualRepetitions: RepeatedQuestionGroup[];
  numericalPatterns: NumericalPatternItem[];
  diagramQuestions: DiagramQuestionItem[];
  importantPatterns: ImportantPatternGroup[];
  suggestedPreparation: SuggestedPreparationPlan;
  warnings: string[];
}

export interface SubjectMappingTarget {
  subjectId: string;
  shortCode: string;
  name: string;
}

export interface CombinedSyllabusMappingItem {
  subjectId: string;
  shortCode: string;
  subjectName: string;
  extractedSyllabusText: string;
  modulesDetected: string[];
  confidence: ConfidenceLevel;
  pageNumbers: number[];
}

export interface CombinedSyllabusMappingResponse {
  provider: 'gemini';
  modelName: string;
  cached: boolean;
  mappedAt: string;
  extractedFullText: string;
  mappings: CombinedSyllabusMappingItem[];
  unassignedSections: string[];
  warnings: string[];
}
