import {
  CURRENT_DATA_VERSION,
  PyqPaper,
  StudyMaterials,
  TopicAnalysisItem,
  TopicAnalysisResult,
  TopicMatchedQuestion,
  TopicPriority,
} from '@/types/planner';

export interface TopicAnalysisProvider {
  readonly name: string;
  analyze(materials: StudyMaterials): Promise<TopicAnalysisResult>;
}

interface ParsedTopicCandidate {
  id: string;
  topicName: string;
  moduleName: string;
  rawText: string;
  keywords: string[];
  contextTokens: string[];
  order: number;
}

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'in',
  'into',
  'is',
  'of',
  'on',
  'or',
  'the',
  'to',
  'vs',
  'with',
  'algorithm',
  'algorithms',
  'basic',
  'basics',
  'classic',
  'concept',
  'concepts',
  'detection',
  'example',
  'general',
  'handling',
  'introduction',
  'management',
  'method',
  'methods',
  'model',
  'models',
  'overview',
  'problem',
  'problems',
  'recovery',
  'solution',
  'solutions',
  'structure',
  'structures',
  'system',
  'systems',
  'technique',
  'techniques',
  'topic',
  'topics',
  'types',
]);

const MODULE_HEADER_REGEX =
  /^(?:unit|module|chapter|part|section)\s*[0-9ivx]+(?:\s*[:.\-–]\s*(.+))?$/i;

const METADATA_LINE_REGEX =
  /^(?:course|subject|syllabus|paper|code|credits?|semester)\s*:/i;

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeStableTopicId(topicName: string): string {
  const slug = normalizeText(topicName)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  let hash = 0;
  for (let i = 0; i < topicName.length; i += 1) {
    hash = (hash * 31 + topicName.charCodeAt(i)) >>> 0;
  }
  return `topic_${slug || 'item'}_${hash.toString(36)}`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripBulletPrefix(line: string): string {
  return line
    .replace(/^\s*(?:[-*•●▪]+|\d+[.)]|\([a-z0-9]+\))\s*/i, '')
    .trim();
}

function extractContextTokens(text: string): string[] {
  return normalizeText(text)
    .split(/[^a-z0-9-]+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

export function buildKeywordsForText(
  topicName: string,
  extraText: string
): string[] {
  const keywordSet = new Set<string>();
  const combined = `${topicName}, ${extraText}`;

  const addPhrase = (phrase: string) => {
    const cleaned = normalizeText(phrase).replace(/^[-–:]+|[-–:]+$/g, '');
    if (cleaned.length >= 2 && !STOP_WORDS.has(cleaned)) {
      keywordSet.add(cleaned);
      if (
        cleaned.length >= 5 &&
        cleaned.endsWith('s') &&
        !cleaned.endsWith('ss') &&
        !cleaned.endsWith('us') &&
        !cleaned.endsWith('is')
      ) {
        keywordSet.add(cleaned.slice(0, -1));
      }
    }
  };

  addPhrase(topicName);

  const segments = combined.replace(/[()]/g, ',').split(/[,;/|]+/);

  for (const segment of segments) {
    const trimmed = segment.trim();
    if (!trimmed) {
      continue;
    }
    addPhrase(trimmed);

    if (/\bvs\.?\b/i.test(trimmed)) {
      trimmed.split(/\bvs\.?\b/i).forEach(addPhrase);
    }

    const rawWords = trimmed.split(/\s+/);
    for (const rawWord of rawWords) {
      const cleanWord = rawWord.replace(/[^a-zA-Z0-9-]/g, '');
      const normalizedWord = cleanWord.toLowerCase();
      const isAcronym =
        cleanWord.length >= 2 &&
        cleanWord === cleanWord.toUpperCase() &&
        /[A-Z]/.test(cleanWord);
      if (
        (isAcronym || rawWords.length === 1 || normalizedWord.length >= 8) &&
        !STOP_WORDS.has(normalizedWord)
      ) {
        keywordSet.add(normalizedWord);
        if (
          !isAcronym &&
          normalizedWord.length >= 6 &&
          normalizedWord.endsWith('s') &&
          !normalizedWord.endsWith('ss') &&
          !normalizedWord.endsWith('us') &&
          !normalizedWord.endsWith('is')
        ) {
          keywordSet.add(normalizedWord.slice(0, -1));
        }
      }
    }
  }

  return Array.from(keywordSet);
}

export function parseSyllabusTopics(syllabus: string): ParsedTopicCandidate[] {
  const lines = syllabus
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let currentModule = 'General Syllabus';
  const rawEntries: { moduleName: string; line: string }[] = [];

  for (const line of lines) {
    if (MODULE_HEADER_REGEX.test(line) || /^#{1,3}\s+/.test(line)) {
      currentModule = line.replace(/^#+\s*/, '').trim();
      continue;
    }

    if (METADATA_LINE_REGEX.test(line)) {
      continue;
    }

    const cleaned = stripBulletPrefix(line);
    if (cleaned.length > 0) {
      rawEntries.push({ moduleName: currentModule, line: cleaned });
    }
  }

  const candidates: ParsedTopicCandidate[] = [];
  const seenNames = new Set<string>();
  const shouldSplitCommaLines = rawEntries.length < 6;

  let order = 0;
  for (const entry of rawEntries) {
    const colonIndex = entry.line.indexOf(':');
    const hasPrefixLabel =
      colonIndex > 2 && colonIndex < entry.line.length - 1;

    if (hasPrefixLabel) {
      const topicName = entry.line.slice(0, colonIndex).trim();
      const details = entry.line.slice(colonIndex + 1).trim();
      const normalized = normalizeText(topicName);

      if (!seenNames.has(normalized)) {
        seenNames.add(normalized);
        candidates.push({
          id: makeStableTopicId(topicName),
          topicName,
          moduleName: entry.moduleName,
          rawText: entry.line,
          keywords: buildKeywordsForText(topicName, details),
          contextTokens: extractContextTokens(topicName),
          order,
        });
        order += 1;
      }
      continue;
    }

    const commaParts = entry.line
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

    if (shouldSplitCommaLines && commaParts.length > 1) {
      for (const part of commaParts) {
        const normalized = normalizeText(part);
        if (!seenNames.has(normalized)) {
          seenNames.add(normalized);
          candidates.push({
            id: makeStableTopicId(part),
            topicName: part,
            moduleName: entry.moduleName,
            rawText: part,
            keywords: buildKeywordsForText(part, ''),
            contextTokens: extractContextTokens(part),
            order,
          });
          order += 1;
        }
      }
    } else {
      const normalized = normalizeText(entry.line);
      if (!seenNames.has(normalized)) {
        seenNames.add(normalized);
        candidates.push({
          id: makeStableTopicId(entry.line),
          topicName: entry.line,
          moduleName: entry.moduleName,
          rawText: entry.line,
          keywords: buildKeywordsForText(entry.line, ''),
          contextTokens: extractContextTokens(entry.line),
          order,
        });
        order += 1;
      }
    }
  }

  return candidates;
}

function extractPaperYearLabel(paper: PyqPaper): string {
  const yearMatch = paper.title.match(/\b(19|20)\d{2}\b/);
  if (yearMatch) {
    return yearMatch[0];
  }
  return paper.title.trim() || 'PYQ';
}

function splitPaperIntoDisplaySegments(
  content: string
): { normalized: string; raw: string }[] {
  const rawSegments = content
    .split(/(?:\r?\n)+|(?=\(\s*[a-z]\s*\))|(?=\bQ\.?\s*\d+)/i)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 4);

  const source =
    rawSegments.length > 0 ? rawSegments : [content.trim()].filter(Boolean);

  return source.map((raw) => ({
    raw,
    normalized: normalizeText(raw),
  }));
}

function matchesKeywordInSegment(segment: string, keyword: string): boolean {
  if (!keyword) {
    return false;
  }

  const pattern = escapeRegExp(normalizeText(keyword));
  if (!pattern) {
    return false;
  }

  const regex =
    keyword.length >= 4
      ? new RegExp(`\\b${pattern}s?\\b`, 'i')
      : new RegExp(`\\b${pattern}\\b`, 'i');

  if (regex.test(segment)) {
    return true;
  }

  if (
    keyword === 'process states' &&
    /\bprocess\s+(?:state|transition)/i.test(segment)
  ) {
    return true;
  }

  return false;
}

function determinePriority(
  frequencyCount: number,
  paperCount: number,
  totalPyqs: number
): TopicPriority {
  if (frequencyCount === 0) {
    return 'Low';
  }

  const multiPaperThreshold = Math.min(2, totalPyqs);
  if (paperCount >= multiPaperThreshold || frequencyCount >= 3) {
    return 'High';
  }

  if (frequencyCount >= 2) {
    return 'Medium';
  }

  return 'Low';
}

export function sortTopicItems(
  topics: TopicAnalysisItem[]
): TopicAnalysisItem[] {
  return [...topics].sort((a, b) => {
    if (b.frequencyCount !== a.frequencyCount) {
      return b.frequencyCount - a.frequencyCount;
    }
    if (b.appearedInYears.length !== a.appearedInYears.length) {
      return b.appearedInYears.length - a.appearedInYears.length;
    }
    const priorityRank: Record<TopicPriority, number> = {
      High: 3,
      Medium: 2,
      Low: 1,
    };
    if (priorityRank[b.priority] !== priorityRank[a.priority]) {
      return priorityRank[b.priority] - priorityRank[a.priority];
    }
    return a.topicName.localeCompare(b.topicName);
  });
}

function scoreTopicAgainstPapers(
  keywords: string[],
  contextTokens: string[],
  keywordOwnerCount: Map<string, number>,
  contextTokenCount: Map<string, number>,
  paperSegments: {
    pyqId: string;
    pyqTitle: string;
    yearLabel: string;
    segments: { normalized: string; raw: string }[];
  }[]
): {
  frequencyCount: number;
  appearedInYears: string[];
  matchedQuestions: TopicMatchedQuestion[];
} {
  let frequencyCount = 0;
  const matchedYears = new Set<string>();
  const matchedQuestions: TopicMatchedQuestion[] = [];

  for (const paper of paperSegments) {
    paper.segments.forEach((segment, segIndex) => {
      const segmentHits: string[] = [];

      for (const kw of keywords) {
        if (!matchesKeywordInSegment(segment.normalized, kw)) {
          continue;
        }

        const isSharedKeyword = (keywordOwnerCount.get(kw) ?? 0) > 1;
        if (isSharedKeyword) {
          const uniqueContextTokens = contextTokens.filter(
            (ctx) => (contextTokenCount.get(ctx) ?? 0) === 1
          );
          const contextPool =
            uniqueContextTokens.length > 0 ? uniqueContextTokens : contextTokens;
          const hasTopicContext = contextPool.some((ctx) =>
            matchesKeywordInSegment(segment.normalized, ctx)
          );
          if (!hasTopicContext) {
            continue;
          }
        }

        segmentHits.push(kw);
      }

      if (segmentHits.length > 0) {
        frequencyCount += 1;
        matchedYears.add(paper.yearLabel);
        matchedQuestions.push({
          id: `${paper.pyqId}_q_${segIndex}`,
          pyqId: paper.pyqId,
          pyqTitle: paper.pyqTitle,
          yearLabel: paper.yearLabel,
          questionText: segment.raw,
        });
      }
    });
  }

  const appearedInYears = Array.from(matchedYears).sort((a, b) =>
    b.localeCompare(a)
  );

  return {
    frequencyCount,
    appearedInYears,
    matchedQuestions,
  };
}

function derivePyqOnlyCandidates(pyqs: PyqPaper[]): ParsedTopicCandidate[] {
  const phraseCounts = new Map<
    string,
    { label: string; moduleName: string; paperHits: Set<string>; order: number }
  >();
  let order = 0;

  const stopPhraseLead =
    /^(?:q\.?\s*\d+(?:\s*\([a-z0-9]+\))?[\s.:)-]*|(?:explain|define|derive|state|prove|find|calculate|solve|determine|obtain|draw|sketch|write|short\s+note\s+on|what\s+is|discuss|compare|differentiate\s+between|evaluate|express|using|verify|describe|with\s+(?:a\s+)?neat\s+diagram)\s+)+/i;

  for (const paper of pyqs) {
    const segments = splitPaperIntoDisplaySegments(paper.content);
    for (const seg of segments) {
      let cleaned = seg.raw
        .replace(stopPhraseLead, '')
        .replace(/\(\s*\d+\s*(?:marks?|m)\s*\)/gi, '')
        .replace(/[?.:;!,]+$/g, '')
        .trim();

      if (cleaned.length < 4) continue;
      if (cleaned.length > 55) {
        cleaned = cleaned.split(/[,.?;:]/)[0].trim().slice(0, 52).trim();
      }
      if (cleaned.length < 4) continue;

      const norm = normalizeText(cleaned);
      if (!norm || STOP_WORDS.has(norm)) continue;

      const existing = phraseCounts.get(norm);
      if (existing) {
        existing.paperHits.add(paper.id);
      } else {
        phraseCounts.set(norm, {
          label: cleaned.charAt(0).toUpperCase() + cleaned.slice(1),
          moduleName: 'PYQ Trend Topic (No Syllabus)',
          paperHits: new Set([paper.id]),
          order,
        });
        order += 1;
      }
    }
  }

  return Array.from(phraseCounts.values())
    .sort((a, b) => b.paperHits.size - a.paperHits.size || a.order - b.order)
    .slice(0, 18)
    .map((entry) => ({
      id: makeStableTopicId(entry.label),
      topicName: entry.label,
      moduleName: entry.moduleName,
      rawText: entry.label,
      keywords: buildKeywordsForText(entry.label, ''),
      contextTokens: extractContextTokens(entry.label),
      order: entry.order,
    }));
}

export function analyzeTopicFrequency(
  materials: StudyMaterials,
  providerName: string
): TopicAnalysisResult {
  const hasSyllabus = materials.syllabus.trim().length > 0;
  const candidates = hasSyllabus
    ? parseSyllabusTopics(materials.syllabus)
    : derivePyqOnlyCandidates(materials.pyqs);

  const keywordOwnerCount = new Map<string, number>();
  const contextTokenCount = new Map<string, number>();
  for (const candidate of candidates) {
    for (const kw of candidate.keywords) {
      keywordOwnerCount.set(kw, (keywordOwnerCount.get(kw) ?? 0) + 1);
    }
    for (const ctx of new Set(candidate.contextTokens)) {
      contextTokenCount.set(ctx, (contextTokenCount.get(ctx) ?? 0) + 1);
    }
  }

  const paperSegments = materials.pyqs.map((paper) => ({
    pyqId: paper.id,
    pyqTitle: paper.title,
    yearLabel: extractPaperYearLabel(paper),
    segments: splitPaperIntoDisplaySegments(paper.content),
  }));

  const scoredTopics: TopicAnalysisItem[] = candidates.map((candidate) => {
    const scored = scoreTopicAgainstPapers(
      candidate.keywords,
      candidate.contextTokens,
      keywordOwnerCount,
      contextTokenCount,
      paperSegments
    );

    return {
      id: candidate.id,
      topicName: candidate.topicName,
      originalTopicName: candidate.topicName,
      moduleName: candidate.moduleName,
      frequencyCount: scored.frequencyCount,
      appearedInYears: scored.appearedInYears,
      priority: determinePriority(
        scored.frequencyCount,
        scored.appearedInYears.length,
        materials.pyqs.length
      ),
      priorityReason: hasSyllabus
        ? `Local keyword match (${scored.frequencyCount} occurrence(s) across ${scored.appearedInYears.length} year(s))`
        : `PYQ-Only local match (${scored.frequencyCount} occurrence(s) without syllabus)`,
      matchedQuestions: scored.matchedQuestions,
      relatedKeywords: candidate.keywords,
      isManuallyEdited: false,
      analysisSource: 'local_fallback',
    };
  });

  return {
    version: CURRENT_DATA_VERSION,
    topics: sortTopicItems(scoredTopics),
    analyzedAt: new Date().toISOString(),
    materialsUpdatedAt: materials.updatedAt,
    totalPyqsAnalyzed: materials.pyqs.length,
    providerName,
  };
}

export class LocalTopicAnalysisProvider implements TopicAnalysisProvider {
  readonly name = 'Local Keyword Analyzer (Offline Fallback)';

  async analyze(materials: StudyMaterials): Promise<TopicAnalysisResult> {
    if (materials.pyqs.length === 0) {
      throw new Error('Add at least one PYQ paper before analyzing.');
    }

    const effectiveName = materials.syllabus.trim()
      ? this.name
      : 'Local Keyword Analyzer (PYQ-Only Fallback)';
    return analyzeTopicFrequency(materials, effectiveName);
  }
}

let activeProvider: TopicAnalysisProvider = new LocalTopicAnalysisProvider();

export function setTopicAnalysisProvider(provider: TopicAnalysisProvider): void {
  activeProvider = provider;
}

export async function analyzeStudyTopics(
  materials: StudyMaterials
): Promise<TopicAnalysisResult> {
  return activeProvider.analyze(materials);
}

function findMatchingExistingTopic(
  candidate: TopicAnalysisItem,
  existingTopics: TopicAnalysisItem[]
): TopicAnalysisItem | undefined {
  const normCandidate = normalizeText(candidate.topicName);

  return existingTopics.find((existing) => {
    if (existing.id === candidate.id) {
      return true;
    }
    if (
      existing.originalTopicName &&
      normalizeText(existing.originalTopicName) === normCandidate
    ) {
      return true;
    }
    if (normalizeText(existing.topicName) === normCandidate) {
      return true;
    }
    return existing.relatedKeywords.some(
      (kw) => normalizeText(kw) === normCandidate
    );
  });
}

export async function synchronizeTopicsWithMaterials(
  materials: StudyMaterials,
  existingAnalysis: TopicAnalysisResult | null,
  options?: { forceFresh?: boolean }
): Promise<TopicAnalysisResult> {
  const forceFresh = options?.forceFresh ?? false;

  if (
    !forceFresh &&
    existingAnalysis &&
    existingAnalysis.materialsUpdatedAt === materials.updatedAt &&
    existingAnalysis.topics.length > 0
  ) {
    return existingAnalysis;
  }

  const fresh = await analyzeStudyTopics(materials);

  if (forceFresh || !existingAnalysis || existingAnalysis.topics.length === 0) {
    return fresh;
  }

  // Merge fresh analysis with existing manual edits without overwriting manual changes or creating duplicates.
  const paperSegments = materials.pyqs.map((paper) => ({
    pyqId: paper.id,
    pyqTitle: paper.title,
    yearLabel: extractPaperYearLabel(paper),
    segments: splitPaperIntoDisplaySegments(paper.content),
  }));

  const keywordOwnerCount = new Map<string, number>();
  const contextTokenCount = new Map<string, number>();
  for (const t of fresh.topics) {
    for (const kw of t.relatedKeywords) {
      keywordOwnerCount.set(kw, (keywordOwnerCount.get(kw) ?? 0) + 1);
    }
    for (const ctx of new Set(extractContextTokens(t.topicName))) {
      contextTokenCount.set(ctx, (contextTokenCount.get(ctx) ?? 0) + 1);
    }
  }

  const mergedIds = new Set<string>();
  const mergedTopics: TopicAnalysisItem[] = fresh.topics.map((freshTopic) => {
    const existing = findMatchingExistingTopic(
      freshTopic,
      existingAnalysis.topics
    );

    if (!existing) {
      mergedIds.add(freshTopic.id);
      return freshTopic;
    }

    mergedIds.add(existing.id);
    const mergedKeywords = Array.from(
      new Set([
        ...freshTopic.relatedKeywords,
        ...existing.relatedKeywords.map((kw) => normalizeText(kw)).filter(Boolean),
        normalizeText(existing.topicName),
      ])
    );

    const rescored = scoreTopicAgainstPapers(
      mergedKeywords,
      extractContextTokens(existing.topicName),
      keywordOwnerCount,
      contextTokenCount,
      paperSegments
    );

    const useExistingManual = Boolean(existing.isManuallyEdited);

    return {
      ...freshTopic,
      id: existing.id,
      topicName: useExistingManual ? existing.topicName : freshTopic.topicName,
      originalTopicName:
        existing.originalTopicName ?? freshTopic.originalTopicName,
      priority: useExistingManual
        ? existing.priority
        : determinePriority(
            rescored.frequencyCount,
            rescored.appearedInYears.length,
            materials.pyqs.length
          ),
      frequencyCount: rescored.frequencyCount,
      appearedInYears: rescored.appearedInYears,
      matchedQuestions: rescored.matchedQuestions,
      relatedKeywords: mergedKeywords,
      isManuallyEdited: useExistingManual,
    };
  });

  return {
    ...fresh,
    topics: sortTopicItems(mergedTopics),
  };
}

export function applyManualTopicUpdate(
  currentResult: TopicAnalysisResult,
  materials: StudyMaterials | null,
  topicId: string,
  updates: {
    topicName: string;
    priority: TopicPriority;
    relatedKeywords: string[];
  }
): TopicAnalysisResult {
  const cleanName = updates.topicName.trim();
  const cleanKeywords = Array.from(
    new Set(
      [
        cleanName,
        ...updates.relatedKeywords,
      ]
        .map((kw) => normalizeText(kw))
        .filter((kw) => kw.length >= 2)
    )
  );

  const paperSegments = materials
    ? materials.pyqs.map((paper) => ({
        pyqId: paper.id,
        pyqTitle: paper.title,
        yearLabel: extractPaperYearLabel(paper),
        segments: splitPaperIntoDisplaySegments(paper.content),
      }))
    : [];

  const updatedTopics = currentResult.topics.map((topic) => {
    if (topic.id !== topicId) {
      return topic;
    }

    const baseKeywords = Array.from(
      new Set([...cleanKeywords, ...buildKeywordsForText(cleanName, '')])
    );

    if (paperSegments.length > 0) {
      const rescored = scoreTopicAgainstPapers(
        baseKeywords,
        extractContextTokens(cleanName),
        new Map(),
        new Map(),
        paperSegments
      );

      return {
        ...topic,
        topicName: cleanName || topic.topicName,
        priority: updates.priority,
        relatedKeywords: baseKeywords,
        frequencyCount: rescored.frequencyCount,
        appearedInYears: rescored.appearedInYears,
        matchedQuestions: rescored.matchedQuestions,
        isManuallyEdited: true,
      };
    }

    return {
      ...topic,
      topicName: cleanName || topic.topicName,
      priority: updates.priority,
      relatedKeywords: baseKeywords,
      isManuallyEdited: true,
    };
  });

  return {
    ...currentResult,
    topics: sortTopicItems(updatedTopics),
  };
}

export async function analyzeSubjectTopics(params: {
  subjectId: string;
  subjectShortCode: string;
  syllabusText: string;
  pyqDocs: {
    id: string;
    examYear: string;
    paperTitle: string;
    extractedText: string;
  }[];
  existingResult: TopicAnalysisResult | null;
  materialsUpdatedAt: string;
  forceFresh?: boolean;
}): Promise<TopicAnalysisResult> {
  const validPyqs = params.pyqDocs
    .filter((p) => p.extractedText.trim().length > 0)
    .map((p) => ({
      id: p.id,
      title: [p.examYear.trim(), p.paperTitle.trim()].filter(Boolean).join(' – ') || 'PYQ Paper',
      content: p.extractedText,
    }));

  if (validPyqs.length === 0) {
    throw new Error(
      `Add at least one PYQ paper with readable or manually entered text for ${params.subjectShortCode} offline local analysis, or use AI analysis for scanned PDFs.`
    );
  }

  const materials: StudyMaterials = {
    syllabus: params.syllabusText,
    pyqs: validPyqs,
    updatedAt: params.materialsUpdatedAt,
  };

  const synchronized = await synchronizeTopicsWithMaterials(
    materials,
    params.existingResult,
    { forceFresh: params.forceFresh }
  );

  // Guarantee subject-scoped IDs and subject metadata so identical topic names never merge across subjects.
  const scopedTopics: TopicAnalysisItem[] = synchronized.topics.map((topic) => {
    const baseId = topic.id.includes('__')
      ? topic.id.split('__').slice(1).join('__')
      : topic.id;
    return {
      ...topic,
      id: `${params.subjectId}__${baseId}`,
      subjectId: params.subjectId,
      subjectShortCode: params.subjectShortCode,
    };
  });

  return {
    ...synchronized,
    topics: sortTopicItems(scopedTopics),
  };
}

