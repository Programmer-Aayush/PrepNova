import {
  ACADEMIC_PRESETS,
  createCustomProfile,
  createProfileFromPreset,
  createSubjectRecord,
  createUniqueId,
} from '@/services/academicPresetService';
import { ensureAcademicWorkspaceInitialized } from '@/services/migrationService';
import {
  deletePersistentPdf,
  deleteSubjectPdfDirectory,
} from '@/services/pdfStorageService';
import {
  analyzeSubjectTopics,
  applyManualTopicUpdate,
} from '@/services/topicAnalysisService';
import {
  loadAcademicState,
  saveAcademicState,
} from '@/storage/academicStorage';
import {
  AcademicProfile,
  AcademicStoreState,
  AnalysisMode,
  CombinedSyllabusDocument,
  CombinedSyllabusMappingItem,
  CURRENT_DATA_VERSION,
  ExtractionStatus,
  PdfClassification,
  PyqDocument,
  Subject,
  SubjectAiAnalysisResult,
  SyllabusDocument,
  SyllabusSourceType,
  TopicAnalysisResult,
  TopicPriority,
} from '@/types/planner';

export async function getInitializedAcademicState(): Promise<AcademicStoreState> {
  return ensureAcademicWorkspaceInitialized();
}

export async function switchActiveProfile(
  profileId: string
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  if (!state.profiles.some((p) => p.id === profileId)) {
    return state;
  }
  return saveAcademicState({ ...state, activeProfileId: profileId });
}

export async function createProfileFromPresetAndActivate(
  presetId: string
): Promise<{ state: AcademicStoreState; profile: AcademicProfile }> {
  const state = await ensureAcademicWorkspaceInitialized();
  const preset =
    ACADEMIC_PRESETS.find((p) => p.id === presetId) ?? ACADEMIC_PRESETS[0];
  const { profile, subjects } = createProfileFromPreset(preset);

  const nextState = await saveAcademicState({
    ...state,
    profiles: [...state.profiles, profile],
    activeProfileId: profile.id,
    subjects: [...state.subjects, ...subjects],
  });

  return { state: nextState, profile };
}

export async function createCustomAcademicProfile(input: {
  courseName: string;
  branch: string;
  academicYear: string;
  semester: string;
}): Promise<{ state: AcademicStoreState; profile: AcademicProfile }> {
  const state = await ensureAcademicWorkspaceInitialized();
  const profile = createCustomProfile(input);
  const nextState = await saveAcademicState({
    ...state,
    profiles: [...state.profiles, profile],
    activeProfileId: profile.id,
  });
  return { state: nextState, profile };
}

export async function updateAcademicProfileDetails(
  profileId: string,
  updates: {
    courseName: string;
    branch: string;
    academicYear: string;
    semester: string;
  }
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  const nextProfiles = state.profiles.map((p) =>
    p.id === profileId
      ? {
          ...p,
          courseName: updates.courseName.trim(),
          branch: updates.branch.trim(),
          academicYear: updates.academicYear.trim(),
          semester: updates.semester.trim(),
        }
      : p
  );

  // Keep subjects in this profile aligned if year/semester changed on profile edit.
  const nextSubjects = state.subjects.map((s) =>
    s.profileId === profileId
      ? {
          ...s,
          academicYear: updates.academicYear.trim(),
          semester: updates.semester.trim(),
          updatedAt: new Date().toISOString(),
        }
      : s
  );

  return saveAcademicState({
    ...state,
    profiles: nextProfiles,
    subjects: nextSubjects,
  });
}

export async function addCustomSubject(input: {
  profileId: string;
  shortCode: string;
  name: string;
  academicYear: string;
  semester: string;
}): Promise<{ state: AcademicStoreState; subject: Subject }> {
  const state = await ensureAcademicWorkspaceInitialized();
  const subject = createSubjectRecord(input);
  const nextState = await saveAcademicState({
    ...state,
    subjects: [...state.subjects, subject],
  });
  return { state: nextState, subject };
}

export async function updateSubjectDetails(
  subjectId: string,
  updates: {
    shortCode: string;
    name: string;
    academicYear?: string;
    semester?: string;
  }
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  const cleanCode = updates.shortCode.trim().toUpperCase();
  const cleanName = updates.name.trim();

  const nextSubjects = state.subjects.map((s) =>
    s.id === subjectId
      ? {
          ...s,
          shortCode: cleanCode,
          name: cleanName,
          academicYear: updates.academicYear?.trim() || s.academicYear,
          semester: updates.semester?.trim() || s.semester,
          updatedAt: new Date().toISOString(),
        }
      : s
  );

  // Sync subjectShortCode on stored topics for this subject.
  const existingTopics = state.subjectTopics[subjectId];
  const nextTopicsMap = { ...state.subjectTopics };
  if (existingTopics) {
    nextTopicsMap[subjectId] = {
      ...existingTopics,
      topics: existingTopics.topics.map((t) => ({
        ...t,
        subjectShortCode: cleanCode,
      })),
    };
  }

  return saveAcademicState({
    ...state,
    subjects: nextSubjects,
    subjectTopics: nextTopicsMap,
  });
}

export async function setSubjectArchiveStatus(
  subjectId: string,
  status: 'active' | 'archived'
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  return saveAcademicState({
    ...state,
    subjects: state.subjects.map((s) =>
      s.id === subjectId
        ? { ...s, status, updatedAt: new Date().toISOString() }
        : s
    ),
  });
}

export async function deleteSubjectPermanently(
  subjectId: string
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  deleteSubjectPdfDirectory(subjectId);

  const nextTopicsMap = { ...state.subjectTopics };
  delete nextTopicsMap[subjectId];

  const nextAiMap = { ...state.subjectAiAnalyses };
  delete nextAiMap[subjectId];

  return saveAcademicState({
    ...state,
    subjects: state.subjects.filter((s) => s.id !== subjectId),
    syllabusDocs: state.syllabusDocs.filter((d) => d.subjectId !== subjectId),
    pyqDocs: state.pyqDocs.filter((d) => d.subjectId !== subjectId),
    subjectTopics: nextTopicsMap,
    subjectAiAnalyses: nextAiMap,
  });
}

async function syncSubjectTopicsIfReady(
  state: AcademicStoreState,
  subjectId: string,
  forceFresh = false
): Promise<AcademicStoreState> {
  const subject = state.subjects.find((s) => s.id === subjectId);
  if (!subject) {
    return state;
  }

  const syllabusDoc = state.syllabusDocs.find((d) => d.subjectId === subjectId);
  const pyqDocs = state.pyqDocs.filter((d) => d.subjectId === subjectId);
  const hasPyqText = pyqDocs.some((p) => p.extractedText.trim().length > 0);

  if (!hasPyqText) {
    return state;
  }

  // If Gemini AI analysis already exists and this is not a forced fresh local pass,
  // avoid overwriting rich Gemini topics with local keyword matching.
  const existingTopics = state.subjectTopics[subjectId];
  if (
    !forceFresh &&
    existingTopics &&
    (existingTopics.providerName.toLowerCase().includes('ai') ||
      existingTopics.providerName.toLowerCase().includes('gemini'))
  ) {
    return state;
  }

  const latestTimestamp = [
    syllabusDoc?.updatedAt ?? '',
    ...pyqDocs.map((p) => p.updatedAt),
  ]
    .sort()
    .pop() ?? new Date().toISOString();

  const updatedTopics = await analyzeSubjectTopics({
    subjectId,
    subjectShortCode: subject.shortCode,
    syllabusText: syllabusDoc?.extractedText ?? '',
    pyqDocs,
    existingResult: existingTopics ?? null,
    materialsUpdatedAt: latestTimestamp,
    forceFresh,
  });

  return {
    ...state,
    subjectTopics: {
      ...state.subjectTopics,
      [subjectId]: updatedTopics,
    },
  };
}

export async function saveSubjectSyllabusDocument(
  subjectId: string,
  input: {
    id?: string;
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
  }
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  const existing = state.syllabusDocs.find((d) => d.subjectId === subjectId);
  const now = new Date().toISOString();

  const nextDoc: SyllabusDocument = {
    id: input.id ?? existing?.id ?? createUniqueId('syl'),
    subjectId,
    originalFileName: input.originalFileName,
    localFileUri: input.localFileUri,
    extractedText: input.extractedText,
    extractionStatus: input.extractionStatus,
    extractionMessage: input.extractionMessage,
    fileSize: input.fileSize,
    pageCount: input.pageCount,
    documentHash: input.documentHash ?? existing?.documentHash,
    pdfClassification: input.pdfClassification ?? existing?.pdfClassification,
    sourceType:
      input.sourceType ??
      (input.localFileUri ? 'subject_pdf' : existing?.sourceType ?? 'manual'),
    isSkipped: input.isSkipped ?? false,
    uploadedAt: existing?.uploadedAt ?? now,
    updatedAt: now,
  };

  const nextState: AcademicStoreState = {
    ...state,
    syllabusDocs: existing
      ? state.syllabusDocs.map((d) =>
          d.subjectId === subjectId ? nextDoc : d
        )
      : [...state.syllabusDocs, nextDoc],
  };

  const syncedState = await syncSubjectTopicsIfReady(nextState, subjectId, false);
  return saveAcademicState(syncedState);
}

export async function skipSubjectSyllabus(
  subjectId: string
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  const existing = state.syllabusDocs.find((d) => d.subjectId === subjectId);
  const now = new Date().toISOString();

  if (existing?.localFileUri) {
    deletePersistentPdf(existing.localFileUri);
  }

  const skippedDoc: SyllabusDocument = {
    id: existing?.id ?? createUniqueId('syl'),
    subjectId,
    originalFileName: '',
    localFileUri: '',
    extractedText: '',
    extractionStatus: 'manual_entry',
    extractionMessage:
      'Syllabus skipped — you can analyze previous-year question papers without uploading a syllabus.',
    fileSize: 0,
    sourceType: 'skipped',
    isSkipped: true,
    uploadedAt: existing?.uploadedAt ?? now,
    updatedAt: now,
  };

  return saveAcademicState({
    ...state,
    syllabusDocs: existing
      ? state.syllabusDocs.map((d) =>
          d.subjectId === subjectId ? skippedDoc : d
        )
      : [...state.syllabusDocs, skippedDoc],
  });
}

export async function removeSubjectSyllabusPdf(
  subjectId: string,
  keepText = true
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  const existing = state.syllabusDocs.find((d) => d.subjectId === subjectId);
  if (!existing) {
    return state;
  }

  if (existing.localFileUri) {
    deletePersistentPdf(existing.localFileUri);
  }

  let nextDocs: SyllabusDocument[];
  if (keepText && existing.extractedText.trim()) {
    nextDocs = state.syllabusDocs.map((d) =>
      d.subjectId === subjectId
        ? {
            ...d,
            originalFileName: '',
            localFileUri: '',
            fileSize: 0,
            pageCount: undefined,
            extractionStatus: 'manual_entry',
            extractionMessage: undefined,
            updatedAt: new Date().toISOString(),
          }
        : d
    );
  } else {
    nextDocs = state.syllabusDocs.filter((d) => d.subjectId !== subjectId);
  }

  return saveAcademicState({
    ...state,
    syllabusDocs: nextDocs,
  });
}

export async function upsertSubjectPyqDocument(
  subjectId: string,
  input: {
    id?: string;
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
  }
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  const now = new Date().toISOString();
  const docId = input.id ?? createUniqueId('pyqdoc');
  const existing = state.pyqDocs.find((d) => d.id === docId);

  const nextDoc: PyqDocument = {
    id: docId,
    subjectId,
    examYear: input.examYear.trim(),
    paperTitle: input.paperTitle.trim(),
    originalFileName: input.originalFileName,
    localFileUri: input.localFileUri,
    extractedText: input.extractedText,
    extractionStatus: input.extractionStatus,
    extractionMessage: input.extractionMessage,
    fileSize: input.fileSize,
    pageCount: input.pageCount,
    documentHash: input.documentHash ?? existing?.documentHash,
    pdfClassification: input.pdfClassification ?? existing?.pdfClassification,
    analysisStatus: existing?.analysisStatus ?? 'not_analyzed',
    lastAnalyzedAt: existing?.lastAnalyzedAt,
    uploadedAt: existing?.uploadedAt ?? now,
    updatedAt: now,
  };

  const nextPyqDocs = existing
    ? state.pyqDocs.map((d) => (d.id === docId ? nextDoc : d))
    : [...state.pyqDocs, nextDoc];

  const nextState: AcademicStoreState = {
    ...state,
    pyqDocs: nextPyqDocs,
  };

  const syncedState = await syncSubjectTopicsIfReady(nextState, subjectId, false);
  return saveAcademicState(syncedState);
}

export async function deleteSubjectPyqDocument(
  subjectId: string,
  paperId: string
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  const target = state.pyqDocs.find(
    (d) => d.id === paperId && d.subjectId === subjectId
  );
  if (target?.localFileUri) {
    deletePersistentPdf(target.localFileUri);
  }

  const nextState: AcademicStoreState = {
    ...state,
    pyqDocs: state.pyqDocs.filter((d) => d.id !== paperId),
  };

  const syncedState = await syncSubjectTopicsIfReady(nextState, subjectId, false);
  return saveAcademicState(syncedState);
}

export async function runSubjectTopicAnalysis(
  subjectId: string,
  forceFresh = false
): Promise<{ state: AcademicStoreState; result: TopicAnalysisResult }> {
  const state = await ensureAcademicWorkspaceInitialized();
  const subject = state.subjects.find((s) => s.id === subjectId);
  if (!subject) {
    throw new Error('Subject not found.');
  }

  const syllabusDoc = state.syllabusDocs.find((d) => d.subjectId === subjectId);
  const pyqDocs = state.pyqDocs.filter((d) => d.subjectId === subjectId);

  const result = await analyzeSubjectTopics({
    subjectId,
    subjectShortCode: subject.shortCode,
    syllabusText: syllabusDoc?.extractedText ?? '',
    pyqDocs,
    existingResult: state.subjectTopics[subjectId] ?? null,
    materialsUpdatedAt: new Date().toISOString(),
    forceFresh,
  });

  const nextState = await saveAcademicState({
    ...state,
    subjectTopics: {
      ...state.subjectTopics,
      [subjectId]: result,
    },
  });

  return { state: nextState, result };
}

export async function saveSubjectAiAnalysisResult(
  subjectId: string,
  analysis: SubjectAiAnalysisResult
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  const existingTopicResult = state.subjectTopics[subjectId];
  const existingTopics = existingTopicResult?.topics ?? [];

  // Preserve manual topic renames and priority overrides if user already edited them
  const mergedTopics = analysis.topics.map((freshTopic) => {
    const manualMatch = existingTopics.find(
      (old) =>
        old.isManuallyEdited &&
        (old.id === freshTopic.id ||
          (old.originalTopicName &&
            old.originalTopicName.toLowerCase() ===
              freshTopic.topicName.toLowerCase()) ||
          old.topicName.toLowerCase() === freshTopic.topicName.toLowerCase())
    );
    if (!manualMatch) {
      return freshTopic;
    }
    return {
      ...freshTopic,
      id: manualMatch.id,
      topicName: manualMatch.topicName,
      originalTopicName:
        manualMatch.originalTopicName ?? freshTopic.topicName,
      priority: manualMatch.priority,
      relatedKeywords: Array.from(
        new Set([
          ...freshTopic.relatedKeywords,
          ...manualMatch.relatedKeywords,
        ])
      ),
      confidence: manualMatch.confidence ?? freshTopic.confidence,
      isManuallyEdited: true,
    };
  });

  const topicResult: TopicAnalysisResult = {
    version: CURRENT_DATA_VERSION,
    topics: mergedTopics,
    analyzedAt: analysis.analyzedAt,
    materialsUpdatedAt: analysis.analyzedAt,
    totalPyqsAnalyzed: analysis.papersAnalyzed,
    providerName:
      analysis.provider === 'gemini'
        ? 'Cloud AI Analyzer'
        : 'Local Keyword Analyzer (Offline Fallback)',
  };

  const now = analysis.analyzedAt || new Date().toISOString();
  const nextPyqDocs = state.pyqDocs.map((doc) =>
    doc.subjectId === subjectId
      ? {
          ...doc,
          analysisStatus:
            analysis.provider === 'gemini'
              ? ('ai_completed' as const)
              : ('local_fallback' as const),
          lastAnalyzedAt: now,
        }
      : doc
  );

  return saveAcademicState({
    ...state,
    pyqDocs: nextPyqDocs,
    subjectTopics: {
      ...state.subjectTopics,
      [subjectId]: topicResult,
    },
    subjectAiAnalyses: {
      ...state.subjectAiAnalyses,
      [subjectId]: {
        ...analysis,
        topics: mergedTopics,
      },
    },
  });
}

export async function runOfflineFallbackSubjectAnalysis(params: {
  subjectId: string;
  analysisMode: AnalysisMode;
}): Promise<{ state: AcademicStoreState; aiResult: SubjectAiAnalysisResult }> {
  const { state, result } = await runSubjectTopicAnalysis(
    params.subjectId,
    false
  );
  const subject = state.subjects.find((s) => s.id === params.subjectId)!;
  const pyqs = state.pyqDocs.filter((d) => d.subjectId === params.subjectId);
  const syllabusDoc = state.syllabusDocs.find(
    (d) => d.subjectId === params.subjectId
  );

  const examYears = Array.from(
    new Set(pyqs.map((p) => p.examYear.trim()).filter(Boolean))
  ).sort((a, b) => b.localeCompare(a));

  const aiResult: SubjectAiAnalysisResult = {
    subjectId: subject.id,
    subjectShortCode: subject.shortCode,
    subjectName: subject.name,
    provider: 'local_fallback',
    modelName: 'local-keyword-analyzer',
    cached: false,
    cacheKey: `local_${subject.id}_${Date.now()}`,
    analyzedAt: result.analyzedAt,
    papersAnalyzed: result.totalPyqsAnalyzed,
    examYears,
    totalQuestionsIdentified: result.topics.reduce(
      (sum, t) => sum + t.matchedQuestions.length,
      0
    ),
    repeatedConceptsCount: result.topics.filter((t) => t.frequencyCount >= 2)
      .length,
    diagramQuestionsCount: 0,
    analysisMode: params.analysisMode,
    hasSyllabusContext: Boolean(syllabusDoc?.extractedText.trim()),
    scannedVisualFallbackUsed: false,
    topics: result.topics,
    questions: [],
    exactRepeatedQuestions: [],
    conceptualRepetitions: [],
    numericalPatterns: [],
    diagramQuestions: [],
    importantPatterns: [],
    suggestedPreparation: {
      topicsToStudyFirst: result.topics
        .filter((t) => t.priority === 'High')
        .slice(0, 5)
        .map((t) => t.topicName),
      questionsToPractice: result.topics
        .flatMap((t) => t.matchedQuestions.slice(0, 1))
        .slice(0, 5)
        .map((q) => `${q.yearLabel}: ${q.questionText.slice(0, 90)}`),
      diagramsToUnderstand: [],
      weakAreasToRevise: result.topics
        .filter((t) => t.priority === 'Medium')
        .slice(0, 4)
        .map((t) => t.topicName),
      limitedEvidenceTopics: result.topics
        .filter((t) => t.frequencyCount <= 1)
        .slice(0, 5)
        .map((t) => t.topicName),
      disclaimer:
        'Generated using Offline Local Keyword Analysis (not Cloud AI Vision). Scanned images/diagrams are not inspected in offline mode.',
    },
    warnings: [
      'Generated using offline local keyword fallback. Connect to your AI backend to analyze scanned PDFs and engineering diagrams.',
    ],
  };

  const saved = await saveSubjectAiAnalysisResult(params.subjectId, aiResult);
  return { state: saved, aiResult };
}

export async function saveCombinedSyllabusMappingRecord(
  doc: Omit<CombinedSyllabusDocument, 'id' | 'uploadedAt' | 'updatedAt'> & {
    id?: string;
  }
): Promise<{ state: AcademicStoreState; record: CombinedSyllabusDocument }> {
  const state = await ensureAcademicWorkspaceInitialized();
  const existing = state.combinedSyllabi.find(
    (c) => c.id === doc.id || c.profileId === doc.profileId
  );
  const now = new Date().toISOString();

  if (
    existing?.localFileUri &&
    doc.localFileUri &&
    existing.localFileUri !== doc.localFileUri
  ) {
    deletePersistentPdf(existing.localFileUri);
  }

  const record: CombinedSyllabusDocument = {
    ...doc,
    id: doc.id ?? existing?.id ?? createUniqueId('combsyl'),
    uploadedAt: existing?.uploadedAt ?? now,
    updatedAt: now,
  };

  const nextCombined = existing
    ? state.combinedSyllabi.map((c) => (c.id === existing.id ? record : c))
    : [...state.combinedSyllabi, record];

  const nextState = await saveAcademicState({
    ...state,
    combinedSyllabi: nextCombined,
  });
  return { state: nextState, record };
}

export async function applyCombinedSyllabusMappingsToSubjects(
  combinedDocId: string,
  mappings: CombinedSyllabusMappingItem[]
): Promise<AcademicStoreState> {
  let state = await ensureAcademicWorkspaceInitialized();
  const combined = state.combinedSyllabi.find((c) => c.id === combinedDocId);
  if (!combined) {
    return state;
  }

  const now = new Date().toISOString();
  const updatedMappings = mappings.map((m) => ({ ...m, applied: true }));

  // Store mappings separately per subject without duplicating the combined PDF binary
  const nextSyllabusDocs = [...state.syllabusDocs];
  for (const mapping of updatedMappings) {
    if (!mapping.extractedSyllabusText.trim()) continue;
    const existingIdx = nextSyllabusDocs.findIndex(
      (d) => d.subjectId === mapping.subjectId
    );
    const prev = existingIdx >= 0 ? nextSyllabusDocs[existingIdx] : undefined;

    const sylDoc: SyllabusDocument = {
      id: prev?.id ?? createUniqueId('syl'),
      subjectId: mapping.subjectId,
      originalFileName: combined.originalFileName,
      localFileUri: '',
      extractedText: mapping.extractedSyllabusText.trim(),
      extractionStatus: 'extraction_completed',
      extractionMessage: `Mapped from Combined Semester Syllabus (${combined.originalFileName || 'Semester Syllabus'}). PDF is shared without duplication.`,
      fileSize: 0,
      documentHash: combined.documentHash,
      sourceType: 'combined_syllabus',
      isSkipped: false,
      uploadedAt: prev?.uploadedAt ?? now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      nextSyllabusDocs[existingIdx] = sylDoc;
    } else {
      nextSyllabusDocs.push(sylDoc);
    }
  }

  state = {
    ...state,
    syllabusDocs: nextSyllabusDocs,
    combinedSyllabi: state.combinedSyllabi.map((c) =>
      c.id === combinedDocId
        ? { ...c, mappings: updatedMappings, updatedAt: now }
        : c
    ),
  };

  return saveAcademicState(state);
}

export async function updateSubjectManualTopic(
  subjectId: string,
  topicId: string,
  updates: {
    topicName: string;
    priority: TopicPriority;
    relatedKeywords: string[];
  }
): Promise<AcademicStoreState> {
  const state = await loadAcademicState();
  const currentResult = state.subjectTopics[subjectId];
  if (!currentResult) {
    return state;
  }

  const syllabusDoc = state.syllabusDocs.find((d) => d.subjectId === subjectId);
  const pyqDocs = state.pyqDocs.filter((d) => d.subjectId === subjectId);
  const materialsLike = syllabusDoc
    ? {
        syllabus: syllabusDoc.extractedText,
        pyqs: pyqDocs.map((p) => ({
          id: p.id,
          title: [p.examYear, p.paperTitle].filter(Boolean).join(' – '),
          content: p.extractedText,
        })),
        updatedAt: syllabusDoc.updatedAt,
      }
    : null;

  const updatedResult = applyManualTopicUpdate(
    currentResult,
    materialsLike,
    topicId,
    updates
  );

  return saveAcademicState({
    ...state,
    subjectTopics: {
      ...state.subjectTopics,
      [subjectId]: updatedResult,
    },
  });
}

export async function assignUnassignedSyllabusToSubject(
  targetSubjectId: string
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  const unassigned = state.unassigned;
  if (!unassigned?.syllabusText) {
    return state;
  }

  const afterSave = await saveSubjectSyllabusDocument(targetSubjectId, {
    originalFileName: '',
    localFileUri: '',
    extractedText: unassigned.syllabusText,
    extractionStatus: 'manual_entry',
    fileSize: 0,
  });

  const nextUnassigned =
    unassigned.pyqs.length > 0
      ? { ...unassigned, syllabusText: null }
      : null;

  return saveAcademicState({
    ...afterSave,
    unassigned: nextUnassigned,
  });
}

export async function assignUnassignedPyqToSubject(
  pyqId: string,
  targetSubjectId: string
): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  const unassigned = state.unassigned;
  const targetPyq = unassigned?.pyqs.find((p) => p.id === pyqId);
  if (!unassigned || !targetPyq) {
    return state;
  }

  const afterSave = await upsertSubjectPyqDocument(targetSubjectId, {
    examYear: targetPyq.examYear,
    paperTitle: targetPyq.title,
    originalFileName: '',
    localFileUri: '',
    extractedText: targetPyq.content,
    extractionStatus: 'manual_entry',
    fileSize: 0,
  });

  const remainingPyqs = unassigned.pyqs.filter((p) => p.id !== pyqId);
  const nextUnassigned =
    unassigned.syllabusText || remainingPyqs.length > 0
      ? { ...unassigned, pyqs: remainingPyqs }
      : null;

  return saveAcademicState({
    ...afterSave,
    unassigned: nextUnassigned,
  });
}

export async function dismissUnassignedMaterials(): Promise<AcademicStoreState> {
  const state = await ensureAcademicWorkspaceInitialized();
  return saveAcademicState({
    ...state,
    unassigned: null,
  });
}
