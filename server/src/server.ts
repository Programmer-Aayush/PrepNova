import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { pathToFileURL } from 'node:url';

import { AiAnalysisService, type UploadedFileInput } from './services/aiAnalysisService.js';
import {
  createAuthMiddleware,
  type AuthenticatedRequest,
} from './services/authMiddleware.js';
import { AnalysisCacheService } from './services/cacheService.js';
import {
  isUsableGeminiApiKey,
  loadServerConfig,
  type ServerConfig,
} from './services/configService.js';
import { GeminiServiceError } from './services/geminiClientService.js';
import { PdfValidationError } from './services/pdfPreparationService.js';
import { UsageTrackingService } from './services/usageTrackingService.js';
import type {
  AnalysisMode,
  PyqPaperInputMeta,
  SubjectMappingTarget,
} from './types.js';

export interface AppInstanceOptions {
  config?: ServerConfig;
  usageService?: UsageTrackingService;
  cacheService?: AnalysisCacheService;
  aiService?: AiAnalysisService;
}

export async function createAppServer(options: AppInstanceOptions = {}) {
  const config = options.config ?? loadServerConfig();
  const usageService =
    options.usageService ??
    new UsageTrackingService({
      userDailyQuota: config.userDailyQuota,
      globalDailyQuota: config.globalDailyQuota,
      rateLimitWindowMs: config.rateLimitWindowMs,
      rateLimitMaxRequests: config.rateLimitMaxRequests,
      storageDir: config.cacheDir,
    });
  await usageService.initialize();

  const cacheService =
    options.cacheService ?? new AnalysisCacheService(config.cacheDir);

  const aiService =
    options.aiService ??
    new AiAnalysisService({
      config,
      cacheService,
      usageService,
    });

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    cors({
      origin: config.corsOrigins.length > 0 ? config.corsOrigins : true,
    })
  );
  app.use(express.json({ limit: '4mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.maxPdfSizeBytes,
      files: config.maxPdfsPerRequest + 2,
    },
  });

  const authMiddleware = createAuthMiddleware(config);

  // Health check exposes ONLY safe operational metadata — never secrets or keys!
  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      provider: 'google-gemini-developer-api',
      freeTierOnly: true,
      modelName: config.geminiModel,
      geminiConfigured: isUsableGeminiApiKey(config.geminiApiKey),
      authRequired: Boolean(config.appAccessToken),
      limits: {
        maxPdfSizeMb: Math.round(config.maxPdfSizeBytes / (1024 * 1024)),
        maxPagesPerAnalysis: config.maxPagesPerAnalysis,
        userDailyQuota: config.userDailyQuota,
        globalDailyQuota: config.globalDailyQuota,
      },
    });
  });

  app.get(
    '/api/usage',
    authMiddleware,
    (req: AuthenticatedRequest, res: Response) => {
      const userId = req.clientId ?? 'anonymous';
      res.json({
        ok: true,
        modelName: config.geminiModel,
        geminiConfigured: isUsableGeminiApiKey(config.geminiApiKey),
        usage: usageService.getSnapshot(userId),
      });
    }
  );

  app.post(
    '/api/analyze-pyqs',
    authMiddleware,
    upload.any(),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const userId = req.clientId ?? 'anonymous';
        const rate = usageService.checkRateLimit(userId);
        if (!rate.allowed) {
          res.status(429).json({
            error: `Too many requests in a short time. Please wait ${rate.retryAfterSeconds ?? 30}s and try again.`,
            code: 'RATE_LIMITED',
            retryAfterSeconds: rate.retryAfterSeconds ?? 30,
          });
          return;
        }

        const subjectId = String(req.body?.subjectId || '').trim();
        const subjectShortCode = String(req.body?.subjectShortCode || '').trim();
        const subjectName = String(req.body?.subjectName || '').trim();
        const rawMode = String(req.body?.analysisMode || 'pyq_only').trim();
        const analysisMode: AnalysisMode =
          rawMode === 'subject_syllabus_pyq' ||
          rawMode === 'combined_syllabus_pyq'
            ? rawMode
            : 'pyq_only';
        const syllabusText = String(req.body?.syllabusText || '');

        if (!subjectId || !subjectShortCode) {
          res.status(400).json({
            error: 'subjectId and subjectShortCode are required.',
          });
          return;
        }

        let papers: PyqPaperInputMeta[] = [];
        try {
          const rawPapers = req.body?.papers;
          const parsed =
            typeof rawPapers === 'string' ? JSON.parse(rawPapers) : rawPapers;
          if (Array.isArray(parsed)) {
            papers = parsed;
          }
        } catch {
          res.status(400).json({
            error: 'Invalid papers metadata JSON.',
          });
          return;
        }

        const uploadedList = Array.isArray(req.files)
          ? (req.files as Express.Multer.File[])
          : [];
        const filesByField = new Map<string, UploadedFileInput>();
        for (const file of uploadedList) {
          filesByField.set(file.fieldname, {
            fieldname: file.fieldname,
            originalname: file.originalname,
            mimetype: file.mimetype,
            buffer: file.buffer,
          });
        }

        const analysis = await aiService.analyzeSubjectPyqs({
          userId,
          subjectId,
          subjectShortCode,
          subjectName: subjectName || subjectShortCode,
          analysisMode,
          syllabusText,
          papers,
          filesByField,
        });

        res.json({
          ok: true,
          analysis,
          usage: usageService.getSnapshot(userId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/map-combined-syllabus',
    authMiddleware,
    upload.single('syllabusPdf'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const userId = req.clientId ?? 'anonymous';
        const rate = usageService.checkRateLimit(userId);
        if (!rate.allowed) {
          res.status(429).json({
            error: `Too many requests in a short time. Please wait ${rate.retryAfterSeconds ?? 30}s and try again.`,
            code: 'RATE_LIMITED',
          });
          return;
        }

        let targets: SubjectMappingTarget[] = [];
        try {
          const rawTargets = req.body?.subjects;
          const parsed =
            typeof rawTargets === 'string'
              ? JSON.parse(rawTargets)
              : rawTargets;
          if (Array.isArray(parsed)) {
            targets = parsed;
          }
        } catch {
          res.status(400).json({ error: 'Invalid subjects JSON array.' });
          return;
        }

        const manualText = String(req.body?.manualText || '');
        const file = req.file;
        const result = await aiService.mapCombinedSyllabus({
          userId,
          targets,
          manualText,
          pdfFile: file
            ? {
                fieldname: file.fieldname,
                originalname: file.originalname,
                mimetype: file.mimetype,
                buffer: file.buffer,
              }
            : undefined,
        });

        res.json({
          ok: true,
          mapping: result,
          usage: usageService.getSnapshot(userId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({
        error:
          err.code === 'LIMIT_FILE_SIZE'
            ? `Uploaded PDF exceeds maximum allowed size (${Math.round(config.maxPdfSizeBytes / (1024 * 1024))} MB).`
            : `Upload error: ${err.message}`,
        code: err.code,
      });
      return;
    }
    if (err instanceof PdfValidationError) {
      res.status(400).json({
        error: err.message,
        code: err.code,
      });
      return;
    }
    if (err instanceof GeminiServiceError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        quotaExhausted: err.quotaExhausted,
      });
      return;
    }

    const message =
      err instanceof Error ? err.message : 'Unexpected backend error.';
    res.status(500).json({
      error: message,
      code: 'INTERNAL_ERROR',
    });
  });

  return { app, config, usageService, cacheService, aiService };
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntryPoint) {
  createAppServer()
    .then(({ app, config }) => {
      app.listen(config.port, '0.0.0.0', () => {
        console.log(
          `[PYQ Gemini Backend] Listening on port ${config.port} | Model=${config.geminiModel} | GeminiKeyConfigured=${isUsableGeminiApiKey(config.geminiApiKey)} | AuthTokenConfigured=${Boolean(config.appAccessToken)}`
        );
      });
    })
    .catch((err) => {
      console.error('Failed to start backend server:', err);
      process.exit(1);
    });
}
