import type {
  AnalysisMode,
  AnalyzedTopicOutput,
  CombinedSyllabusMappingItem,
  CombinedSyllabusMappingResponse,
  ConfidenceLevel,
  DiagramQuestionItem,
  ExtractedQuestion,
  ImportantPatternGroup,
  NumericalPatternItem,
  PriorityTrendLabel,
  QuestionCategory,
  RepeatedQuestionGroup,
  StructuredPyqAnalysisResponse,
  SubjectMappingTarget,
  SuggestedPreparationPlan,
  TopicPriority,
} from '../types.js';

const VALID_CATEGORIES = new Set<QuestionCategory>([
  'Theory',
  'Numerical',
  'Derivation',
  'Diagram-based',
  'Circuit-based',
  'Graph-based',
  'Chemical structure or reaction-based',
  'Case study',
  'Short answer',
  'Long answer',
  'Multi-step problems',
]);

const VALID_TRENDS = new Set<PriorityTrendLabel>([
  'Very Frequently Repeated',
  'Frequently Tested',
  'Repeated Concept',
  'Important Numerical Pattern',
  'Limited Historical Evidence',
]);

function asCleanString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) {
    return [];
  }
  return Array.from(
    new Set(
      val
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
    )
  );
}

function normalizePriority(val: unknown): TopicPriority {
  if (val === 'High' || val === 'Medium' || val === 'Low') {
    return val;
  }
  return 'Medium';
}

function normalizeConfidence(val: unknown): ConfidenceLevel {
  if (val === 'High' || val === 'Medium' || val === 'Low') {
    return val;
  }
  if (val === 'high') return 'High';
  if (val === 'low') return 'Low';
  return 'Medium';
}

function normalizeDifficulty(val: unknown): 'Easy' | 'Medium' | 'Hard' {
  if (val === 'Easy' || val === 'Medium' || val === 'Hard') {
    return val;
  }
  return 'Medium';
}

function normalizeTrendLabel(
  val: unknown,
  priority: TopicPriority,
  frequency: number
): PriorityTrendLabel {
  if (typeof val === 'string' && VALID_TRENDS.has(val as PriorityTrendLabel)) {
    return val as PriorityTrendLabel;
  }
  if (frequency <= 1) return 'Limited Historical Evidence';
  if (priority === 'High') return 'Very Frequently Repeated';
  if (priority === 'Medium') return 'Frequently Tested';
  return 'Repeated Concept';
}

function makeSlugId(prefix: string, seed: string, index: number): string {
  const slug = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  return `${prefix}_${slug || 'item'}_${index + 1}`;
}

/**
 * Parses JSON even if wrapped in markdown code fences and strips invalid responses cleanly.
 */
export function parseGeminiJsonText(rawText: string): unknown {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    throw new Error('Gemini returned an empty response.');
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonCandidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(jsonCandidate);
  } catch {
    const firstBrace = jsonCandidate.indexOf('{');
    const lastBrace = jsonCandidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(jsonCandidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Gemini response did not contain valid JSON.');
  }
}

export function validateAndNormalizeAnalysisPayload(params: {
  rawJson: unknown;
  subjectId: string;
  subjectShortCode: string;
  subjectName: string;
  analysisMode: AnalysisMode;
  hasSyllabusContext: boolean;
  scannedVisualFallbackUsed: boolean;
  modelName: string;
  cacheKey: string;
  validPaperIds: Set<string>;
  paperYearById: Map<string, string>;
  warnings?: string[];
}): StructuredPyqAnalysisResponse {
  if (!params.rawJson || typeof params.rawJson !== 'object') {
    throw new Error('Gemini analysis payload is not a JSON object.');
  }

  const root = params.rawJson as Record<string, unknown>;
  const rawQuestions = Array.isArray(root.questions) ? root.questions : [];
  const rawTopics = Array.isArray(root.topics) ? root.topics : [];

  if (rawQuestions.length === 0 && rawTopics.length === 0) {
    throw new Error(
      'Gemini returned neither extracted questions nor repeated topics.'
    );
  }

  const fallbackPaperId = Array.from(params.validPaperIds)[0] ?? 'unknown_paper';

  const questions: ExtractedQuestion[] = rawQuestions
    .map((item, idx): ExtractedQuestion | null => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const qText = asCleanString(obj.questionText);
      if (!qText) return null;

      const rawPaperId = asCleanString(obj.paperId);
      const paperId = params.validPaperIds.has(rawPaperId)
        ? rawPaperId
        : fallbackPaperId;
      const examYear =
        asCleanString(obj.examYear) ||
        params.paperYearById.get(paperId) ||
        'Unknown Year';
      const pageNum = Number(obj.pageNumber);
      const pageNumber =
        Number.isFinite(pageNum) && pageNum >= 1 ? Math.floor(pageNum) : 1;

      const rawCategories = Array.isArray(obj.categories)
        ? obj.categories.filter(
            (c): c is QuestionCategory =>
              typeof c === 'string' && VALID_CATEGORIES.has(c as QuestionCategory)
          )
        : [];
      const categories: QuestionCategory[] =
        rawCategories.length > 0 ? rawCategories : ['Theory'];

      const hasVisualContent =
        Boolean(obj.hasVisualContent) ||
        categories.includes('Diagram-based') ||
        categories.includes('Circuit-based') ||
        categories.includes('Graph-based') ||
        categories.includes('Chemical structure or reaction-based');

      return {
        id:
          asCleanString(obj.id) ||
          makeSlugId(`q_${params.subjectShortCode.toLowerCase()}`, qText, idx),
        subjectId: params.subjectId,
        paperId,
        examYear,
        pageNumber,
        questionNumber: asCleanString(obj.questionNumber, `Q${idx + 1}`),
        questionText: qText,
        relatedTopic: asCleanString(obj.relatedTopic, 'General Concept'),
        moduleName: asCleanString(
          obj.moduleName,
          params.hasSyllabusContext ? 'Mapped Syllabus' : 'PYQ Trend Module'
        ),
        categories,
        difficulty: normalizeDifficulty(obj.difficulty),
        marks: asCleanString(obj.marks) || undefined,
        hasVisualContent,
        diagramDescription: asCleanString(obj.diagramDescription) || undefined,
        formulasOrConcepts: asStringArray(obj.formulasOrConcepts),
        extractionConfidence: normalizeConfidence(obj.extractionConfidence),
      };
    })
    .filter((q): q is ExtractedQuestion => q !== null);

  const paperCount = Math.max(1, params.validPaperIds.size);

  // Deduplicate topics by normalized topic name and prevent single-paper double counting
  const seenTopicNames = new Set<string>();
  const topics: AnalyzedTopicOutput[] = [];

  for (let idx = 0; idx < rawTopics.length; idx += 1) {
    const item = rawTopics[idx];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const topicName = asCleanString(obj.topicName);
    if (!topicName) continue;

    const normKey = topicName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!normKey || seenTopicNames.has(normKey)) {
      continue;
    }
    seenTopicNames.add(normKey);

    const priority = normalizePriority(obj.priority);
    const rawRefs = Array.isArray(obj.pageReferences) ? obj.pageReferences : [];
    const pageReferences = rawRefs
      .map((ref) => {
        if (!ref || typeof ref !== 'object') return null;
        const r = ref as Record<string, unknown>;
        const pId = asCleanString(r.paperId);
        const validId = params.validPaperIds.has(pId) ? pId : fallbackPaperId;
        const pNum = Number(r.pageNumber);
        return {
          paperId: validId,
          examYear:
            asCleanString(r.examYear) ||
            params.paperYearById.get(validId) ||
            'Unknown Year',
          pageNumber: Number.isFinite(pNum) && pNum >= 1 ? Math.floor(pNum) : 1,
          questionNumber: asCleanString(r.questionNumber) || undefined,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    const matchingQuestionIds = questions
      .filter(
        (q) =>
          q.relatedTopic.toLowerCase().includes(normKey) ||
          normKey.includes(q.relatedTopic.toLowerCase())
      )
      .map((q) => q.id);

    const supportingQuestionIds = Array.from(
      new Set([
        ...asStringArray(obj.supportingQuestionIds),
        ...matchingQuestionIds,
      ])
    );

    const appearedYearsRaw = asStringArray(obj.appearedInYears);
    const derivedYears = Array.from(
      new Set([
        ...appearedYearsRaw,
        ...pageReferences.map((r) => r.examYear).filter(Boolean),
      ])
    ).filter((y) => y !== 'Unknown Year');

    const rawFreq = Number(obj.frequencyCount);
    const uniquePaperRefs = new Set(pageReferences.map((r) => r.paperId)).size;
    const boundedFreq = Math.max(
      1,
      Math.min(
        Math.max(paperCount * 3, 20),
        Number.isFinite(rawFreq) && rawFreq > 0
          ? Math.floor(rawFreq)
          : Math.max(1, uniquePaperRefs, derivedYears.length)
      )
    );

    topics.push({
      id: `${params.subjectId}__${makeSlugId('topic', topicName, idx)}`,
      topicName,
      moduleName: asCleanString(
        obj.moduleName,
        params.hasSyllabusContext ? 'General Module' : 'From PYQ Papers'
      ),
      frequencyCount: boundedFreq,
      appearedInYears: derivedYears,
      papersAnalyzedCount: paperCount,
      priority,
      priorityReason: asCleanString(
        obj.priorityReason,
        `${priority} priority based on ${boundedFreq} occurrence(s) across uploaded papers.`
      ),
      trendLabel: normalizeTrendLabel(obj.trendLabel, priority, boundedFreq),
      relatedKeywords: Array.from(
        new Set([topicName.toLowerCase(), ...asStringArray(obj.relatedKeywords)])
      ).slice(0, 12),
      supportingQuestionIds,
      pageReferences,
      hasLimitedEvidence:
        Boolean(obj.hasLimitedEvidence) || boundedFreq <= 1,
    });
  }

  topics.sort((a, b) => b.frequencyCount - a.frequencyCount);

  const normalizeRepeatedList = (
    rawList: unknown,
    prefix: string
  ): RepeatedQuestionGroup[] => {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .map((item, idx): RepeatedQuestionGroup | null => {
        if (!item || typeof item !== 'object') return null;
        const obj = item as Record<string, unknown>;
        const canonicalQuestion = asCleanString(obj.canonicalQuestion);
        if (!canonicalQuestion) return null;
        const occRaw = Array.isArray(obj.occurrences) ? obj.occurrences : [];
        const occurrences = occRaw
          .map((o) => {
            if (!o || typeof o !== 'object') return null;
            const oObj = o as Record<string, unknown>;
            const pid = asCleanString(oObj.paperId);
            const validId = params.validPaperIds.has(pid) ? pid : fallbackPaperId;
            const pNum = Number(oObj.pageNumber);
            return {
              paperId: validId,
              examYear:
                asCleanString(oObj.examYear) ||
                params.paperYearById.get(validId) ||
                'Unknown Year',
              pageNumber:
                Number.isFinite(pNum) && pNum >= 1 ? Math.floor(pNum) : 1,
              questionNumber: asCleanString(oObj.questionNumber, 'Q?'),
              questionExcerpt: asCleanString(
                oObj.questionExcerpt,
                canonicalQuestion
              ),
            };
          })
          .filter((o): o is NonNullable<typeof o> => o !== null);

        return {
          id: makeSlugId(prefix, canonicalQuestion, idx),
          canonicalQuestion,
          topicName: asCleanString(obj.topicName, 'Core Concept'),
          occurrences,
          explanation: asCleanString(
            obj.explanation,
            'Repeated pattern observed across examination papers.'
          ),
        };
      })
      .filter((x): x is RepeatedQuestionGroup => x !== null);
  };

  const exactRepeatedQuestions = normalizeRepeatedList(
    root.exactRepeatedQuestions,
    'exact'
  );
  const conceptualRepetitions = normalizeRepeatedList(
    root.conceptualRepetitions,
    'concept'
  );

  const numericalPatterns: NumericalPatternItem[] = Array.isArray(
    root.numericalPatterns
  )
    ? root.numericalPatterns
        .map((item, idx): NumericalPatternItem | null => {
          if (!item || typeof item !== 'object') return null;
          const obj = item as Record<string, unknown>;
          const patternTitle = asCleanString(obj.patternTitle);
          if (!patternTitle) return null;
          const occRaw = Array.isArray(obj.occurrences) ? obj.occurrences : [];
          return {
            id: makeSlugId('num', patternTitle, idx),
            patternTitle,
            topicName: asCleanString(obj.topicName, 'Numerical Topic'),
            formulaOrMethod: asCleanString(obj.formulaOrMethod, 'Standard Method'),
            typicalSteps: asStringArray(obj.typicalSteps),
            occurrences: occRaw
              .map((o) => {
                if (!o || typeof o !== 'object') return null;
                const oObj = o as Record<string, unknown>;
                const pid = asCleanString(oObj.paperId);
                const validId = params.validPaperIds.has(pid)
                  ? pid
                  : fallbackPaperId;
                const pNum = Number(oObj.pageNumber);
                return {
                  paperId: validId,
                  examYear:
                    asCleanString(oObj.examYear) ||
                    params.paperYearById.get(validId) ||
                    'Unknown Year',
                  pageNumber:
                    Number.isFinite(pNum) && pNum >= 1 ? Math.floor(pNum) : 1,
                  questionNumber: asCleanString(oObj.questionNumber, 'Q?'),
                };
              })
              .filter((o): o is NonNullable<typeof o> => o !== null),
          };
        })
        .filter((x): x is NumericalPatternItem => x !== null)
    : [];

  const diagramQuestionsFromRoot: DiagramQuestionItem[] = Array.isArray(
    root.diagramQuestions
  )
    ? root.diagramQuestions
        .map((item, idx): DiagramQuestionItem | null => {
          if (!item || typeof item !== 'object') return null;
          const obj = item as Record<string, unknown>;
          const diagramDescription = asCleanString(obj.diagramDescription);
          if (!diagramDescription) return null;
          const pid = asCleanString(obj.paperId);
          const validId = params.validPaperIds.has(pid) ? pid : fallbackPaperId;
          const pNum = Number(obj.pageNumber);
          return {
            id: makeSlugId('diag', diagramDescription, idx),
            paperId: validId,
            examYear:
              asCleanString(obj.examYear) ||
              params.paperYearById.get(validId) ||
              'Unknown Year',
            pageNumber: Number.isFinite(pNum) && pNum >= 1 ? Math.floor(pNum) : 1,
            questionNumber: asCleanString(obj.questionNumber, 'Q?'),
            visualType: asCleanString(obj.visualType, 'Engineering Diagram'),
            diagramDescription,
            relatedTopic: asCleanString(obj.relatedTopic, 'Visual Concept'),
            keyElementsOrLabels: asStringArray(obj.keyElementsOrLabels),
          };
        })
        .filter((x): x is DiagramQuestionItem => x !== null)
    : [];

  // Fallback synthesize diagram items if questions flagged hasVisualContent without listing diagramQuestions
  const diagramQuestions: DiagramQuestionItem[] =
    diagramQuestionsFromRoot.length > 0
      ? diagramQuestionsFromRoot
      : questions
          .filter((q) => q.hasVisualContent)
          .map((q, idx) => ({
            id: makeSlugId('diag_q', q.questionText, idx),
            paperId: q.paperId,
            examYear: q.examYear,
            pageNumber: q.pageNumber,
            questionNumber: q.questionNumber,
            visualType: q.categories[0] || 'Diagram-based',
            diagramDescription:
              q.diagramDescription ||
              `Visual/diagram element referenced in ${q.questionNumber} (${q.examYear}, page ${q.pageNumber}).`,
            relatedTopic: q.relatedTopic,
            keyElementsOrLabels: q.formulasOrConcepts,
          }));

  const importantPatterns: ImportantPatternGroup[] = Array.isArray(
    root.importantPatterns
  )
    ? root.importantPatterns
        .map((grp): ImportantPatternGroup | null => {
          if (!grp || typeof grp !== 'object') return null;
          const g = grp as Record<string, unknown>;
          const rawItems = Array.isArray(g.items) ? g.items : [];
          const items = rawItems
            .map((it) => {
              if (!it || typeof it !== 'object') return null;
              const obj = it as Record<string, unknown>;
              const title = asCleanString(obj.title);
              if (!title) return null;
              const count = Number(obj.evidenceCount);
              return {
                title,
                topicName: asCleanString(obj.topicName, title),
                evidenceCount:
                  Number.isFinite(count) && count >= 1 ? Math.floor(count) : 1,
                years: asStringArray(obj.years),
                pageRefs: asStringArray(obj.pageRefs),
              };
            })
            .filter((x): x is NonNullable<typeof x> => x !== null);
          if (items.length === 0) return null;
          const allowedCategories = new Set([
            'Numerical Patterns',
            'Important Derivations',
            'Frequently Tested Theory',
            'Diagram-Based Problems',
            'Application & Case Studies',
          ]);
          const catStr = asCleanString(g.category);
          const category = (
            allowedCategories.has(catStr) ? catStr : 'Frequently Tested Theory'
          ) as ImportantPatternGroup['category'];
          return { category, items };
        })
        .filter((g): g is ImportantPatternGroup => g !== null)
    : [];

  const prepRaw =
    root.suggestedPreparation && typeof root.suggestedPreparation === 'object'
      ? (root.suggestedPreparation as Record<string, unknown>)
      : {};

  const suggestedPreparation: SuggestedPreparationPlan = {
    topicsToStudyFirst: asStringArray(prepRaw.topicsToStudyFirst).length
      ? asStringArray(prepRaw.topicsToStudyFirst)
      : topics
          .filter((t) => t.priority === 'High')
          .slice(0, 5)
          .map((t) => t.topicName),
    questionsToPractice: asStringArray(prepRaw.questionsToPractice).length
      ? asStringArray(prepRaw.questionsToPractice)
      : exactRepeatedQuestions
          .slice(0, 5)
          .map((q) => q.canonicalQuestion),
    diagramsToUnderstand: asStringArray(prepRaw.diagramsToUnderstand).length
      ? asStringArray(prepRaw.diagramsToUnderstand)
      : diagramQuestions
          .slice(0, 5)
          .map((d) => `${d.visualType}: ${d.relatedTopic} (p.${d.pageNumber})`),
    weakAreasToRevise: asStringArray(prepRaw.weakAreasToRevise),
    limitedEvidenceTopics: asStringArray(prepRaw.limitedEvidenceTopics).length
      ? asStringArray(prepRaw.limitedEvidenceTopics)
      : topics
          .filter((t) => t.hasLimitedEvidence)
          .slice(0, 5)
          .map((t) => t.topicName),
    disclaimer:
      'Based solely on historical PYQ patterns and uploaded study material. High repetition indicates past exam emphasis, not a guarantee of upcoming exam questions.',
  };

  const examYears = Array.from(
    new Set(
      [
        ...Array.from(params.paperYearById.values()),
        ...questions.map((q) => q.examYear),
      ].filter((y) => Boolean(y) && y !== 'Unknown Year')
    )
  ).sort((a, b) => b.localeCompare(a));

  return {
    provider: 'gemini',
    modelName: params.modelName,
    cached: false,
    cacheKey: params.cacheKey,
    analyzedAt: new Date().toISOString(),
    summary: {
      subjectId: params.subjectId,
      subjectShortCode: params.subjectShortCode,
      subjectName: params.subjectName,
      papersAnalyzed: paperCount,
      examYears,
      totalQuestionsIdentified: questions.length,
      repeatedConceptsCount:
        exactRepeatedQuestions.length + conceptualRepetitions.length,
      diagramQuestionsCount: diagramQuestions.length,
      analysisMode: params.analysisMode,
      hasSyllabusContext: params.hasSyllabusContext,
      scannedVisualFallbackUsed: params.scannedVisualFallbackUsed,
    },
    topics,
    questions,
    exactRepeatedQuestions,
    conceptualRepetitions,
    numericalPatterns,
    diagramQuestions,
    importantPatterns,
    suggestedPreparation,
    warnings: params.warnings ?? [],
  };
}

export function validateCombinedSyllabusMappingPayload(params: {
  rawJson: unknown;
  targets: SubjectMappingTarget[];
  modelName: string;
  extractedFullTextFallback: string;
}): CombinedSyllabusMappingResponse {
  if (!params.rawJson || typeof params.rawJson !== 'object') {
    throw new Error('Combined syllabus mapping response is not a JSON object.');
  }

  const root = params.rawJson as Record<string, unknown>;
  const rawMappings = Array.isArray(root.mappings) ? root.mappings : [];
  const targetById = new Map(params.targets.map((t) => [t.subjectId, t]));
  const targetByCode = new Map(
    params.targets.map((t) => [t.shortCode.trim().toUpperCase(), t])
  );

  const mappings: CombinedSyllabusMappingItem[] = [];
  const seenSubjectIds = new Set<string>();

  for (const raw of rawMappings) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const candidateId = asCleanString(obj.subjectId);
    const candidateCode = asCleanString(obj.shortCode).toUpperCase();
    const target =
      targetById.get(candidateId) ?? targetByCode.get(candidateCode);

    if (!target || seenSubjectIds.has(target.subjectId)) {
      continue;
    }

    const text = asCleanString(obj.extractedSyllabusText);
    if (!text) continue;

    seenSubjectIds.add(target.subjectId);
    const pageNums = Array.isArray(obj.pageNumbers)
      ? obj.pageNumbers
          .map((n) => Number(n))
          .filter((n) => Number.isFinite(n) && n >= 1)
          .map((n) => Math.floor(n))
      : [];

    mappings.push({
      subjectId: target.subjectId,
      shortCode: target.shortCode,
      subjectName: target.name,
      extractedSyllabusText: text,
      modulesDetected: asStringArray(obj.modulesDetected),
      confidence: normalizeConfidence(obj.confidence),
      pageNumbers: pageNums,
    });
  }

  return {
    provider: 'gemini',
    modelName: params.modelName,
    cached: false,
    mappedAt: new Date().toISOString(),
    extractedFullText:
      asCleanString(root.extractedFullText) || params.extractedFullTextFallback,
    mappings,
    unassignedSections: asStringArray(root.unassignedSections),
    warnings: asStringArray(root.warnings),
  };
}
