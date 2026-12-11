import { Platform } from 'react-native';

import { ensureAiClientId, loadUserPreferences } from '@/storage/preferencesStorage';
import {
  AnalysisMode,
  CombinedSyllabusMappingItem,
  ConfidenceLevel,
  PyqDocument,
  Subject,
  SubjectAiAnalysisResult,
  SyllabusDocument,
} from '@/types/planner';

export interface BackendHealthInfo {
  ok: boolean;
  provider: string;
  freeTierOnly: boolean;
  modelName: string;
  geminiConfigured: boolean;
  authRequired: boolean;
  limits: {
    maxPdfSizeMb: number;
    maxPagesPerAnalysis: number;
    userDailyQuota: number;
    globalDailyQuota: number;
  };
}

export interface BackendUsageInfo {
  dateKey: string;
  userId: string;
  userRequestsToday: number;
  userDailyQuota: number;
  globalRequestsToday: number;
  globalDailyQuota: number;
  remainingUserQuota: number;
  remainingGlobalQuota: number;
}

export class GeminiBackendError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly isQuotaExhausted: boolean;
  readonly isNetworkError: boolean;
  readonly isUnauthorized: boolean;

  constructor(params: {
    message: string;
    statusCode?: number;
    code?: string;
    isQuotaExhausted?: boolean;
    isNetworkError?: boolean;
    isUnauthorized?: boolean;
  }) {
    super(params.message);
    this.name = 'GeminiBackendError';
    this.statusCode = params.statusCode ?? 500;
    this.code = params.code ?? 'BACKEND_ERROR';
    this.isQuotaExhausted = Boolean(params.isQuotaExhausted);
    this.isNetworkError = Boolean(params.isNetworkError);
    this.isUnauthorized = Boolean(params.isUnauthorized);
  }
}

export interface BackendCombinedMappingOutput {
  provider: 'gemini';
  modelName: string;
  cached: boolean;
  mappedAt: string;
  extractedFullText: string;
  mappings: CombinedSyllabusMappingItem[];
  unassignedSections: string[];
  warnings: string[];
}

export function normalizeBackendUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return 'http://localhost:8787';
  }
  return trimmed;
}

export function isLikelyGeminiApiKey(value: string): boolean {
  return /^AIza[0-9A-Za-z_-]{20,}$/.test(value.trim());
}

async function buildHeaders(includeJsonContentType = false): Promise<Record<string, string>> {
  const prefs = await loadUserPreferences();
  const clientId = await ensureAiClientId();

  const headers: Record<string, string> = {
    'x-client-id': clientId,
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (prefs.aiClientToken && !isLikelyGeminiApiKey(prefs.aiClientToken)) {
    headers.Authorization = `Bearer ${prefs.aiClientToken}`;
  }
  return headers;
}

async function appendFileToFormData(
  formData: FormData,
  fieldName: string,
  localFileUri: string,
  fileName: string
): Promise<boolean> {
  if (!localFileUri) {
    return false;
  }

  if (Platform.OS === 'web') {
    const res = await fetch(localFileUri);
    const blob = await res.blob();
    formData.append(fieldName, blob, fileName || 'document.pdf');
    return true;
  }

  // Native iOS / Android FormData file object
  formData.append(fieldName, {
    uri: localFileUri,
    name: fileName || 'document.pdf',
    type: 'application/pdf',
  } as unknown as Blob);
  return true;
}

function parseErrorPayload(
  status: number,
  body: Record<string, unknown> | null
): GeminiBackendError {
  const message =
    typeof body?.error === 'string' && body.error.trim()
      ? body.error.trim()
      : status === 429
        ? 'AI usage limit reached. Please try again later.'
        : `Backend request failed (${status}).`;

  const code =
    typeof body?.code === 'string'
      ? body.code
      : status === 429
        ? 'QUOTA_EXHAUSTED'
        : 'BACKEND_ERROR';

  return new GeminiBackendError({
    message,
    statusCode: status,
    code,
    isQuotaExhausted: status === 429 || Boolean(body?.quotaExhausted),
    isUnauthorized: status === 401 || status === 403,
  });
}

export async function testGeminiBackendConnection(
  customUrl?: string,
  customToken?: string
): Promise<{ health: BackendHealthInfo; usage?: BackendUsageInfo }> {
  const prefs = await loadUserPreferences();
  const baseUrl = normalizeBackendUrl(customUrl ?? prefs.aiBackendUrl ?? '');

  let healthRes: Response;
  try {
    healthRes = await fetch(`${baseUrl}/health`, {
      method: 'GET',
    });
  } catch {
    throw new GeminiBackendError({
      message: `Could not reach backend at ${baseUrl}. Make sure the backend server is running and on the same network.`,
      statusCode: 0,
      code: 'NETWORK_ERROR',
      isNetworkError: true,
    });
  }

  const healthJson = (await healthRes.json().catch(() => null)) as
    | BackendHealthInfo
    | Record<string, unknown>
    | null;

  if (!healthRes.ok || !healthJson || !('ok' in healthJson)) {
    throw parseErrorPayload(
      healthRes.status,
      (healthJson as Record<string, unknown> | null) ?? null
    );
  }

  const headers = await buildHeaders(false);
  if (customToken !== undefined) {
    if (isLikelyGeminiApiKey(customToken)) {
      throw new GeminiBackendError({
        message:
          'Never enter your private AI API key in the mobile app. Keep it only in server/.env on your backend server.',
        statusCode: 400,
        code: 'KEY_IN_CLIENT_FORBIDDEN',
      });
    }
    if (customToken.trim()) {
      headers.Authorization = `Bearer ${customToken.trim()}`;
    } else {
      delete headers.Authorization;
    }
  }

  let usage: BackendUsageInfo | undefined;
  try {
    const usageRes = await fetch(`${baseUrl}/api/usage`, {
      method: 'GET',
      headers,
    });
    if (usageRes.ok) {
      const usageJson = (await usageRes.json()) as {
        usage?: BackendUsageInfo;
      };
      usage = usageJson.usage;
    } else if (usageRes.status === 401 || usageRes.status === 403) {
      const errBody = (await usageRes.json().catch(() => null)) as Record<
        string,
        unknown
      > | null;
      throw parseErrorPayload(usageRes.status, errBody);
    }
  } catch (err) {
    if (err instanceof GeminiBackendError) {
      throw err;
    }
  }

  return {
    health: healthJson as BackendHealthInfo,
    usage,
  };
}

export async function analyzeSubjectPyqsWithGemini(params: {
  subject: Subject;
  analysisMode: AnalysisMode;
  syllabusDoc: SyllabusDocument | null;
  combinedMappedSyllabusText?: string;
  pyqDocs: PyqDocument[];
  signal?: AbortSignal;
  onStageChange?: (stage: string) => void;
}): Promise<{
  analysis: SubjectAiAnalysisResult;
  usage?: BackendUsageInfo;
}> {
  const prefs = await loadUserPreferences();
  const baseUrl = normalizeBackendUrl(prefs.aiBackendUrl ?? '');
  const headers = await buildHeaders(false);

  params.onStageChange?.('Preparing PDFs & metadata...');

  const formData = new FormData();
  formData.append('subjectId', params.subject.id);
  formData.append('subjectShortCode', params.subject.shortCode);
  formData.append('subjectName', params.subject.name);
  formData.append('analysisMode', params.analysisMode);

  const effectiveSyllabusText =
    params.analysisMode === 'combined_syllabus_pyq'
      ? params.combinedMappedSyllabusText?.trim() ||
        params.syllabusDoc?.extractedText?.trim() ||
        ''
      : params.analysisMode === 'subject_syllabus_pyq'
        ? params.syllabusDoc?.extractedText?.trim() || ''
        : '';

  formData.append('syllabusText', effectiveSyllabusText);

  if (
    params.analysisMode === 'subject_syllabus_pyq' &&
    params.syllabusDoc?.localFileUri
  ) {
    await appendFileToFormData(
      formData,
      'syllabusPdf',
      params.syllabusDoc.localFileUri,
      params.syllabusDoc.originalFileName || 'syllabus.pdf'
    );
  }

  const paperMetaList = [];
  for (let i = 0; i < params.pyqDocs.length; i += 1) {
    const pyq = params.pyqDocs[i];
    const fieldName = `pyqPdf_${i}`;
    let hasAttachedPdf = false;
    if (pyq.localFileUri) {
      hasAttachedPdf = await appendFileToFormData(
        formData,
        fieldName,
        pyq.localFileUri,
        pyq.originalFileName || `pyq_${i + 1}.pdf`
      );
    }

    if (hasAttachedPdf || pyq.extractedText.trim().length > 0) {
      paperMetaList.push({
        paperId: pyq.id,
        examYear: pyq.examYear,
        paperTitle: pyq.paperTitle,
        originalFileName: pyq.originalFileName,
        manualOrExtractedText: pyq.extractedText,
        fieldName: hasAttachedPdf ? fieldName : undefined,
      });
    }
  }

  if (paperMetaList.length === 0) {
    throw new GeminiBackendError({
      message:
        'Add at least one PYQ PDF or manually typed question paper before starting AI analysis.',
      statusCode: 400,
      code: 'NO_PYQS',
    });
  }

  formData.append('papers', JSON.stringify(paperMetaList));

  params.onStageChange?.('Uploading to your secure AI backend...');

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/analyze-pyqs`, {
      method: 'POST',
      headers,
      body: formData,
      signal: params.signal,
    });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new GeminiBackendError({
        message: 'AI analysis was cancelled.',
        statusCode: 0,
        code: 'CANCELLED',
      });
    }
    throw new GeminiBackendError({
      message: `Cannot connect to AI backend at ${baseUrl}. Check internet/Wi-Fi and backend status, or use Offline Local Analysis.`,
      statusCode: 0,
      code: 'NETWORK_ERROR',
      isNetworkError: true,
    });
  }

  const payload = (await response.json().catch(() => null)) as
    | {
        ok?: boolean;
        analysis?: SubjectAiAnalysisResult;
        usage?: BackendUsageInfo;
        error?: string;
        code?: string;
        quotaExhausted?: boolean;
      }
    | null;

  if (!response.ok || !payload?.ok || !payload.analysis) {
    throw parseErrorPayload(
      response.status,
      (payload as Record<string, unknown> | null) ?? null
    );
  }

  // Scope topic IDs cleanly by subjectId to guarantee cross-subject isolation
  const scopedTopics = payload.analysis.topics.map((t) => ({
    ...t,
    id: t.id.startsWith(`${params.subject.id}__`)
      ? t.id
      : `${params.subject.id}__${t.id}`,
    subjectId: params.subject.id,
    subjectShortCode: params.subject.shortCode,
    analysisSource: 'gemini' as const,
    matchedQuestions: Array.isArray(t.matchedQuestions)
      ? t.matchedQuestions
      : payload.analysis!.questions
          .filter(
            (q) =>
              t.supportingQuestionIds?.includes(q.id) ||
              q.relatedTopic.toLowerCase() === t.topicName.toLowerCase()
          )
          .map((q) => ({
            id: q.id,
            pyqId: q.paperId,
            pyqTitle: `${q.examYear} (p.${q.pageNumber})`,
            yearLabel: q.examYear,
            questionText: `${q.questionNumber}: ${q.questionText}`,
          })),
  }));

  return {
    analysis: {
      ...payload.analysis,
      topics: scopedTopics,
    },
    usage: payload.usage,
  };
}

export async function mapCombinedSyllabusWithGemini(params: {
  subjects: Subject[];
  pdfUri?: string;
  pdfName?: string;
  manualText?: string;
  signal?: AbortSignal;
}): Promise<{
  mapping: BackendCombinedMappingOutput;
  usage?: BackendUsageInfo;
}> {
  const prefs = await loadUserPreferences();
  const baseUrl = normalizeBackendUrl(prefs.aiBackendUrl ?? '');
  const headers = await buildHeaders(false);

  const formData = new FormData();
  formData.append(
    'subjects',
    JSON.stringify(
      params.subjects.map((s) => ({
        subjectId: s.id,
        shortCode: s.shortCode,
        name: s.name,
      }))
    )
  );
  if (params.manualText?.trim()) {
    formData.append('manualText', params.manualText.trim());
  }
  if (params.pdfUri) {
    await appendFileToFormData(
      formData,
      'syllabusPdf',
      params.pdfUri,
      params.pdfName || 'combined-syllabus.pdf'
    );
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/map-combined-syllabus`, {
      method: 'POST',
      headers,
      body: formData,
      signal: params.signal,
    });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new GeminiBackendError({
        message: 'Combined syllabus mapping cancelled.',
        statusCode: 0,
        code: 'CANCELLED',
      });
    }
    throw new GeminiBackendError({
      message: `Could not reach backend at ${baseUrl}. Check internet/backend connection or map manually.`,
      statusCode: 0,
      code: 'NETWORK_ERROR',
      isNetworkError: true,
    });
  }

  const payload = (await response.json().catch(() => null)) as
    | {
        ok?: boolean;
        mapping?: BackendCombinedMappingOutput;
        usage?: BackendUsageInfo;
        error?: string;
        code?: string;
        quotaExhausted?: boolean;
      }
    | null;

  if (!response.ok || !payload?.ok || !payload.mapping) {
    throw parseErrorPayload(
      response.status,
      (payload as Record<string, unknown> | null) ?? null
    );
  }

  return {
    mapping: payload.mapping,
    usage: payload.usage,
  };
}

/**
 * Helper to locally split a manually pasted combined syllabus by subject codes/names when offline.
 */
export function splitCombinedSyllabusLocally(
  fullText: string,
  subjects: Subject[]
): BackendCombinedMappingOutput {
  const lines = fullText.split(/\r?\n/);
  const buckets = new Map<string, string[]>();
  const unassigned: string[] = [];

  for (const s of subjects) {
    buckets.set(s.id, []);
  }

  let currentSubjectId: string | null = null;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (currentSubjectId) {
        buckets.get(currentSubjectId)?.push('');
      }
      continue;
    }

    const lower = trimmed.toLowerCase();
    const matchedSubject = subjects.find((s) => {
      const code = s.shortCode.trim().toLowerCase();
      const name = s.name.trim().toLowerCase();
      const codeRegex = new RegExp(`\\b${code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      return codeRegex.test(trimmed) || (name.length >= 5 && lower.includes(name));
    });

    if (matchedSubject) {
      currentSubjectId = matchedSubject.id;
    }

    if (currentSubjectId) {
      buckets.get(currentSubjectId)?.push(rawLine);
    } else {
      unassigned.push(rawLine);
    }
  }

  const mappings = subjects
    .map((s): CombinedSyllabusMappingItem | null => {
      const text = (buckets.get(s.id) ?? []).join('\n').trim();
      if (!text) return null;
      return {
        subjectId: s.id,
        shortCode: s.shortCode,
        subjectName: s.name,
        extractedSyllabusText: text,
        modulesDetected: [] as string[],
        confidence: 'Medium' as ConfidenceLevel,
        pageNumbers: [1],
      };
    })
    .filter((item): item is CombinedSyllabusMappingItem => item !== null);

  return {
    provider: 'gemini',
    modelName: 'local-heading-matcher',
    cached: false,
    mappedAt: new Date().toISOString(),
    extractedFullText: fullText,
    mappings,
    unassignedSections: unassigned.filter(Boolean).slice(0, 20),
    warnings: [
      'Matched locally by subject codes/names. Review and adjust any misplaced sections.',
    ],
  };
}
