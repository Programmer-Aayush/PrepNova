import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { describe, it } from 'node:test';
import * as mupdf from 'mupdf';

import { createAppServer } from '../src/server.js';
import { AiAnalysisService } from '../src/services/aiAnalysisService.js';
import { AnalysisCacheService } from '../src/services/cacheService.js';
import {
  isConfiguredModelAllowed,
  isUsableGeminiApiKey,
  loadServerConfig,
  normalizeEnvSecret,
  sanitizeSecretFromText,
} from '../src/services/configService.js';
import {
  classifyGeminiError,
  type GeminiClientLike,
} from '../src/services/geminiClientService.js';
import {
  PdfValidationError,
  inspectPdfDocument,
} from '../src/services/pdfPreparationService.js';
import { renderPdfPagesToPngBase64 } from '../src/services/pdfRenderService.js';
import { parseGeminiJsonText } from '../src/services/responseValidatorService.js';
import { UsageTrackingService } from '../src/services/usageTrackingService.js';

function createRealMupdfDigitalPdf(pageTexts: string[]): Buffer {
  const doc = new mupdf.PDFDocument();
  const font = doc.addSimpleFont(new mupdf.Font('Helvetica'));

  for (const text of pageTexts) {
    const resources = doc.addObject({ Font: { F1: font } });
    const streamContent = `BT /F1 12 Tf 50 720 Td (${text.replace(/[()\\]/g, '')}) Tj ET`;
    const pageObj = doc.addPage([0, 0, 595, 842], 0, resources, streamContent);
    doc.insertPage(-1, pageObj);
  }

  return Buffer.from(doc.saveToBuffer('').asUint8Array());
}

function createRealMupdfScannedPdf(pageCount: number): Buffer {
  const doc = new mupdf.PDFDocument();
  const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 4, 4], false);
  pixmap.clear(220);
  const image = new mupdf.Image(pixmap);
  const imgObj = doc.addImage(image);
  pixmap.destroy();

  for (let i = 0; i < pageCount; i += 1) {
    const resources = doc.addObject({ XObject: { Im1: imgObj } });
    const pageObj = doc.addPage(
      [0, 0, 595, 842],
      0,
      resources,
      'q 300 0 0 200 100 500 cm /Im1 Do Q'
    );
    doc.insertPage(-1, pageObj);
  }

  return Buffer.from(doc.saveToBuffer('').asUint8Array());
}

async function invokeExpressRoute(
  app: Awaited<ReturnType<typeof createAppServer>>['app'],
  method: string,
  url: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; bodyText: string }> {
  return new Promise((resolve) => {
    const socket = new PassThrough();
    const req = new http.IncomingMessage(socket as unknown as never);
    req.method = method;
    req.url = url;
    req.headers = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
    );
    req.push(null);

    const chunks: Buffer[] = [];
    const res = new http.ServerResponse(req);
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = ((chunk: unknown, ...rest: unknown[]) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      return origWrite(chunk as never, ...(rest as [never]));
    }) as typeof res.write;

    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      origEnd(chunk as never, ...(rest as [never]));
      resolve({
        status: res.statusCode,
        bodyText: Buffer.concat(chunks).toString('utf8'),
      });
      return res;
    }) as typeof res.end;

    app(req, res);
  });
}

describe('Security, Free-Tier Model Guard & Quota Controls', () => {
  it('enforces free-tier Flash model allowlist and blocks paid pro/ultra models', () => {
    const proConfig = loadServerConfig({ GEMINI_MODEL: 'gemini-2.5-pro' });
    assert.equal(proConfig.geminiModel, 'gemini-3.8-flash');
    assert.equal(isConfiguredModelAllowed('gemini-2.5-pro'), false);
    assert.equal(isConfiguredModelAllowed('gemini-3.8-flash'), true);
    assert.equal(isConfiguredModelAllowed('gemini-3.5-flash-lite'), true);
  });

  it('normalizes quoted keys, rejects placeholder keys, and supports GOOGLE_API_KEY fallback', () => {
    assert.equal(normalizeEnvSecret('  "AIzaTestKey12345"  '), 'AIzaTestKey12345');
    assert.equal(isUsableGeminiApiKey('your_google_ai_studio_gemini_api_key_here'), false);
    assert.equal(isUsableGeminiApiKey('AIzaSyValidStyleKey123456'), true);

    const fallbackCfg = loadServerConfig({
      GOOGLE_API_KEY: "  'AIzaSyFromGoogleEnvVar1234' ",
    });
    assert.equal(fallbackCfg.geminiApiKey, 'AIzaSyFromGoogleEnvVar1234');
  });

  it('classifies invalid or expired Gemini API key errors without leaking key', () => {
    const err = classifyGeminiError({
      status: 400,
      message: 'API_KEY_INVALID for key AIzaSyBadKey1234567890abcdef',
    });
    assert.equal(err.code, 'INVALID_API_KEY');
    assert.equal(err.statusCode, 502);
    assert.equal(err.message.includes('AIza'), false);
  });

  it('redacts accidental Google API keys and secrets from error text', () => {
    const leaked = 'Request failed with AIzaSyDummyKey1234567890abcdefghij and secretXYZ';
    const sanitized = sanitizeSecretFromText(leaked, ['secretXYZ']);
    assert.equal(sanitized.includes('AIza'), false);
    assert.equal(sanitized.includes('secretXYZ'), false);
  });

  it('maps Gemini 429 quota exhaustion cleanly to structured 429 response', () => {
    const err = classifyGeminiError({
      status: 429,
      message: 'RESOURCE_EXHAUSTED quota exceeded for key AIzaSySecretKey0987654321abcdefgh',
    });
    assert.equal(err.statusCode, 429);
    assert.equal(err.quotaExhausted, true);
    assert.match(err.message, /Gemini AI usage limit reached/i);
    assert.equal(err.message.includes('AIza'), false);
  });

  it('enforces per-user and global daily quotas and sliding rate limits', async () => {
    const tracker = new UsageTrackingService({
      userDailyQuota: 2,
      globalDailyQuota: 3,
      rateLimitWindowMs: 60_000,
      rateLimitMaxRequests: 2,
    });

    assert.equal(tracker.checkRateLimit('stu_1').allowed, true);
    assert.equal(tracker.checkRateLimit('stu_1').allowed, true);
    assert.equal(tracker.checkRateLimit('stu_1').allowed, false);

    assert.equal(tracker.checkQuota('stu_1').allowed, true);
    await tracker.recordGeminiCall('stu_1');
    await tracker.recordGeminiCall('stu_1');
    const userBlocked = tracker.checkQuota('stu_1');
    assert.equal(userBlocked.allowed, false);
    assert.equal(userBlocked.scope, 'user');

    assert.equal(tracker.checkQuota('stu_2').allowed, true);
    await tracker.recordGeminiCall('stu_2');
    const globalBlocked = tracker.checkQuota('stu_2');
    assert.equal(globalBlocked.allowed, false);
    assert.equal(globalBlocked.scope, 'global');
  });
});

describe('PDF Validation, Classification & PNG Fallback Rendering', () => {
  it('classifies real digital PDFs and scanned image PDFs via MuPDF and renders PNG pages', () => {
    const digitalBuf = createRealMupdfDigitalPdf([
      'Q1 Explain Matrices and Eigenvalues in detail (8 Marks) Linear Algebra unit problem.',
    ]);
    const digitalDoc = inspectPdfDocument({
      paperId: 'p1',
      originalFileName: 'am1-2024.pdf',
      buffer: digitalBuf,
      maxBytes: 10 * 1024 * 1024,
      maxPages: 25,
    });
    assert.equal(digitalDoc.classification, 'digital');
    assert.equal(digitalDoc.pageCount, 1);
    assert.match(digitalDoc.combinedExtractedText, /Eigenvalues/);

    const scannedBuf = createRealMupdfScannedPdf(2);
    const scannedDoc = inspectPdfDocument({
      paperId: 'p2',
      originalFileName: 'em-scanned-2023.pdf',
      buffer: scannedBuf,
      maxBytes: 10 * 1024 * 1024,
      maxPages: 25,
    });
    assert.equal(scannedDoc.classification, 'scanned');
    assert.equal(scannedDoc.pageCount, 2);

    const rendered = renderPdfPagesToPngBase64({ buffer: scannedBuf });
    assert.equal(rendered.length, 2);
    assert.equal(rendered[0].pageNumber, 1);
    assert.equal(rendered[1].pageNumber, 2);
    assert.equal(rendered[0].mimeType, 'image/png');
    assert.ok(rendered[0].base64Data.length > 20);
  });

  it('rejects corrupted and encrypted PDFs cleanly', () => {
    assert.throws(
      () =>
        inspectPdfDocument({
          paperId: 'bad',
          originalFileName: 'corrupt.pdf',
          buffer: Buffer.from('%PDF-1.4 broken binary payload'),
          maxBytes: 1024 * 1024,
          maxPages: 20,
        }),
      PdfValidationError
    );

    assert.throws(
      () =>
        inspectPdfDocument({
          paperId: 'enc',
          originalFileName: 'locked.pdf',
          buffer: Buffer.from('%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj'),
          maxBytes: 1024 * 1024,
          maxPages: 20,
        }),
      /password-protected/i
    );
  });
});

describe('AI Analysis Service, Visual Fallback, Caching & Combined Syllabus', () => {
  it('supports PYQ-only mode, triggers scanned PNG vision fallback, and caches duplicate runs', async () => {
    const config = loadServerConfig({
      GEMINI_API_KEY: 'test_server_secret_key_never_leaked',
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
    });
    const cacheService = new AnalysisCacheService();
    const usageService = new UsageTrackingService({
      userDailyQuota: 10,
      globalDailyQuota: 50,
      rateLimitWindowMs: 60_000,
      rateLimitMaxRequests: 10,
    });

    let callCount = 0;
    const mockGeminiClient: GeminiClientLike = {
      async analyzeWithDocuments({ pageImages }) {
        callCount += 1;
        // Simulate first direct PDF call missing scanned questions so visual PNG fallback runs on call #2
        if (!pageImages || pageImages.length === 0) {
          return JSON.stringify({
            questions: [],
            topics: [
              {
                topicName: 'Placeholder',
                frequencyCount: 1,
                appearedInYears: ['2024'],
                priority: 'Low',
              },
            ],
          });
        }
        assert.equal(pageImages[0].images.length, 2);
        return JSON.stringify({
          questions: [
            {
              id: 'q1',
              paperId: 'paper_em_2024',
              examYear: '2024',
              pageNumber: 1,
              questionNumber: 'Q1(a)',
              questionText: 'Draw FBD and determine support reactions of simply supported beam.',
              relatedTopic: 'Free Body Diagrams & Beam Equilibrium',
              moduleName: 'Equilibrium',
              categories: ['Numerical', 'Diagram-based'],
              difficulty: 'Medium',
              marks: '8M',
              hasVisualContent: true,
              diagramDescription: 'Simply supported beam with point load and UDL',
              formulasOrConcepts: ['Sum Fy = 0', 'Sum M = 0'],
              extractionConfidence: 'High',
            },
            {
              id: 'q2',
              paperId: 'paper_em_2024',
              examYear: '2024',
              pageNumber: 2,
              questionNumber: 'Q2(b)',
              questionText: 'Analyze forces in truss members using method of joints.',
              relatedTopic: 'Truss Analysis',
              moduleName: 'Trusses',
              categories: ['Numerical', 'Diagram-based'],
              difficulty: 'Hard',
              hasVisualContent: true,
              diagramDescription: 'Triangular Warren truss with 3 joints',
              formulasOrConcepts: ['Method of Joints'],
              extractionConfidence: 'High',
            },
          ],
          topics: [
            {
              topicName: 'Free Body Diagrams & Beam Equilibrium',
              moduleName: 'Equilibrium',
              frequencyCount: 3,
              appearedInYears: ['2024', '2023'],
              priority: 'High',
              priorityReason: 'Appeared with diagram numericals in 2024 & 2023.',
              trendLabel: 'Very Frequently Repeated',
              pageReferences: [{ paperId: 'paper_em_2024', examYear: '2024', pageNumber: 1 }],
            },
          ],
          diagramQuestions: [
            {
              paperId: 'paper_em_2024',
              examYear: '2024',
              pageNumber: 1,
              questionNumber: 'Q1(a)',
              visualType: 'Free-Body Diagram',
              diagramDescription: 'Beam support reaction FBD',
              relatedTopic: 'Free Body Diagrams & Beam Equilibrium',
              keyElementsOrLabels: ['RA', 'RB', 'UDL'],
            },
          ],
        });
      },
    };

    const service = new AiAnalysisService({
      config,
      cacheService,
      usageService,
      geminiClientFactory: () => mockGeminiClient,
    });

    const scannedPdf = createRealMupdfScannedPdf(2);
    const filesMap = new Map([
      [
        'pyqPdf_0',
        {
          fieldname: 'pyqPdf_0',
          originalname: 'EM_2024_Scanned.pdf',
          mimetype: 'application/pdf',
          buffer: scannedPdf,
        },
      ],
    ]);

    const first = await service.analyzeSubjectPyqs({
      userId: 'stu_test',
      subjectId: 'subj_em',
      subjectShortCode: 'EM',
      subjectName: 'Engineering Mechanics',
      analysisMode: 'pyq_only',
      syllabusText: '',
      papers: [
        {
          paperId: 'paper_em_2024',
          examYear: '2024',
          paperTitle: 'End Semester',
          fieldName: 'pyqPdf_0',
        },
      ],
      filesByField: filesMap,
    });

    assert.equal(callCount, 2);
    assert.equal(first.summary.analysisMode, 'pyq_only');
    assert.equal(first.summary.hasSyllabusContext, false);
    assert.equal(first.summary.scannedVisualFallbackUsed, true);
    assert.equal(first.diagramQuestions.length, 1);
    assert.equal(first.questions[1].pageNumber, 2);
    assert.equal(first.cached, false);

    // Second identical call hits duplicate SHA-256 cache without calling Gemini again
    const second = await service.analyzeSubjectPyqs({
      userId: 'stu_test',
      subjectId: 'subj_em',
      subjectShortCode: 'EM',
      subjectName: 'Engineering Mechanics',
      analysisMode: 'pyq_only',
      syllabusText: '',
      papers: [
        {
          paperId: 'paper_em_2024',
          examYear: '2024',
          paperTitle: 'End Semester',
          fieldName: 'pyqPdf_0',
        },
      ],
      filesByField: filesMap,
    });
    assert.equal(second.cached, true);
    assert.equal(callCount, 2);
  });

  it('rejects malformed Gemini output cleanly', () => {
    assert.throws(() => parseGeminiJsonText('not json at all'), /valid JSON/i);
  });

  it('HTTP server protects routes with APP_ACCESS_TOKEN and never exposes GEMINI_API_KEY', async () => {
    const config = loadServerConfig({
      GEMINI_API_KEY: 'AIzaSySecretKeyNeverExposeInResponses',
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
      APP_ACCESS_TOKEN: 'friends_secret_2026',
    });

    const { app } = await createAppServer({ config });

    const healthRes = await invokeExpressRoute(app, 'GET', '/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.bodyText.includes('AIzaSy'), false);

    const unauthRes = await invokeExpressRoute(app, 'GET', '/api/usage');
    assert.equal(unauthRes.status, 401);

    const leakAttempt = await invokeExpressRoute(app, 'GET', '/api/usage', {
      Authorization: 'Bearer AIzaSySomeClientKey1234567890abcd',
    });
    assert.equal(leakAttempt.status, 403);

    const okRes = await invokeExpressRoute(app, 'GET', '/api/usage', {
      Authorization: 'Bearer friends_secret_2026',
      'x-client-id': 'student_a',
    });
    assert.equal(okRes.status, 200);
  });
});
