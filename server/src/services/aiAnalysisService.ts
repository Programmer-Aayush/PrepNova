import crypto from 'node:crypto';

import { AnalysisCacheService } from './cacheService.js';
import type { ServerConfig } from './configService.js';
import {
  GeminiServiceError,
  OfficialGeminiClient,
  type GeminiClientLike,
  type GeminiFileAttachment,
} from './geminiClientService.js';
import {
  PdfValidationError,
  inspectPdfDocument,
} from './pdfPreparationService.js';
import { renderPdfPagesToPngBase64 } from './pdfRenderService.js';
import {
  buildCombinedSyllabusMappingPrompt,
  buildPyqAnalysisPrompt,
} from './questionExtractionService.js';
import {
  parseGeminiJsonText,
  validateAndNormalizeAnalysisPayload,
  validateCombinedSyllabusMappingPayload,
} from './responseValidatorService.js';
import type { UsageTrackingService } from './usageTrackingService.js';
import type {
  AnalysisMode,
  CombinedSyllabusMappingResponse,
  PreparedPdfDocument,
  PyqPaperInputMeta,
  RenderedPageImage,
  StructuredPyqAnalysisResponse,
  SubjectMappingTarget,
} from '../types.js';

export interface UploadedFileInput {
  fieldname: string;
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

export class AiAnalysisService {
  private readonly config: ServerConfig;
  private readonly cacheService: AnalysisCacheService;
  private readonly usageService: UsageTrackingService;
  private readonly geminiClientFactory: () => GeminiClientLike;

  constructor(params: {
    config: ServerConfig;
    cacheService: AnalysisCacheService;
    usageService: UsageTrackingService;
    geminiClientFactory?: () => GeminiClientLike;
  }) {
    this.config = params.config;
    this.cacheService = params.cacheService;
    this.usageService = params.usageService;
    this.geminiClientFactory =
      params.geminiClientFactory ??
      (() =>
        new OfficialGeminiClient(
          this.config.geminiApiKey,
          this.config.geminiModel
        ));
  }

  async analyzeSubjectPyqs(params: {
    userId: string;
    subjectId: string;
    subjectShortCode: string;
    subjectName: string;
    analysisMode: AnalysisMode;
    syllabusText: string;
    papers: PyqPaperInputMeta[];
    filesByField: Map<string, UploadedFileInput>;
  }): Promise<StructuredPyqAnalysisResponse> {
    if (!params.papers || params.papers.length === 0) {
      throw new PdfValidationError(
        'EMPTY_FILE',
        'At least one PYQ paper (PDF or text) is required for analysis.'
      );
    }

    if (params.papers.length > this.config.maxPdfsPerRequest) {
      throw new PdfValidationError(
        'TOO_MANY_PAGES',
        `Too many PYQ papers submitted (${params.papers.length}). Maximum per analysis is ${this.config.maxPdfsPerRequest}.`
      );
    }

    const preparedPapers: {
      meta: PyqPaperInputMeta;
      preparedPdf?: PreparedPdfDocument;
      rawBuffer?: Buffer;
    }[] = [];

    let totalPdfPages = 0;
    const warnings: string[] = [];

    // 1. Inspect and validate every PDF or text paper locally on backend
    for (const meta of params.papers) {
      const uploaded = meta.fieldName
        ? params.filesByField.get(meta.fieldName)
        : undefined;

      if (uploaded) {
        const preparedPdf = inspectPdfDocument({
          paperId: meta.paperId,
          originalFileName: uploaded.originalname || meta.originalFileName || 'paper.pdf',
          buffer: uploaded.buffer,
          maxBytes: this.config.maxPdfSizeBytes,
          maxPages: this.config.maxPagesPerAnalysis,
        });
        totalPdfPages += preparedPdf.pageCount;
        if (totalPdfPages > this.config.maxPagesPerAnalysis) {
          throw new PdfValidationError(
            'TOO_MANY_PAGES',
            `Combined page count (${totalPdfPages}) exceeds the free-tier limit of ${this.config.maxPagesPerAnalysis} pages per analysis run.`
          );
        }
        preparedPapers.push({
          meta,
          preparedPdf,
          rawBuffer: uploaded.buffer,
        });
      } else if (meta.manualOrExtractedText?.trim()) {
        preparedPapers.push({ meta });
      }
    }

    // Also inspect optional subject syllabus PDF if attached separately
    const syllabusFile = params.filesByField.get('syllabusPdf');
    let effectiveSyllabusText = params.syllabusText.trim();
    let syllabusHash = crypto
      .createHash('sha256')
      .update(effectiveSyllabusText)
      .digest('hex');

    let syllabusPrepared: { doc: PreparedPdfDocument; buffer: Buffer } | null = null;
    if (syllabusFile) {
      const sylDoc = inspectPdfDocument({
        paperId: 'subject_syllabus',
        originalFileName: syllabusFile.originalname || 'syllabus.pdf',
        buffer: syllabusFile.buffer,
        maxBytes: this.config.maxPdfSizeBytes,
        maxPages: this.config.maxPagesPerAnalysis,
      });
      if (!effectiveSyllabusText && sylDoc.combinedExtractedText) {
        effectiveSyllabusText = sylDoc.combinedExtractedText;
      }
      syllabusHash = sylDoc.documentHash;
      syllabusPrepared = { doc: sylDoc, buffer: syllabusFile.buffer };
    }

    if (preparedPapers.length === 0) {
      throw new PdfValidationError(
        'EMPTY_FILE',
        'Upload at least one valid PYQ PDF or provide PYQ text to run analysis.'
      );
    }

    const paperFingerprints = preparedPapers
      .map((p) => ({
        paperId: p.meta.paperId,
        examYear: p.meta.examYear,
        hash:
          p.preparedPdf?.documentHash ??
          crypto
            .createHash('sha256')
            .update(p.meta.manualOrExtractedText ?? '')
            .digest('hex'),
      }))
      .sort((a, b) => a.paperId.localeCompare(b.paperId));

    const cacheKey = AnalysisCacheService.buildCacheKey({
      type: 'pyq_analysis_v1',
      model: this.config.geminiModel,
      subjectShortCode: params.subjectShortCode.toUpperCase(),
      analysisMode: params.analysisMode,
      syllabusHash,
      paperFingerprints,
    });

    // 2. Return duplicate-analysis cache before touching quota
    const cached = await this.cacheService.get<StructuredPyqAnalysisResponse>(
      cacheKey
    );
    if (cached) {
      return {
        ...cached,
        cached: true,
        summary: {
          ...cached.summary,
          subjectId: params.subjectId,
        },
      };
    }

    // 3. Enforce quota limits right before calling Gemini
    const quotaCheck = this.usageService.checkQuota(params.userId);
    if (!quotaCheck.allowed) {
      throw new GeminiServiceError({
        message:
          quotaCheck.reason ??
          'Gemini AI usage limit reached. Please try again later.',
        statusCode: 429,
        code: 'QUOTA_EXHAUSTED',
        quotaExhausted: true,
      });
    }

    const geminiClient = this.geminiClientFactory();

    const pdfAttachments: GeminiFileAttachment[] = [];
    if (syllabusPrepared) {
      pdfAttachments.push({
        paperId: 'subject_syllabus',
        label: `Syllabus PDF (${syllabusPrepared.doc.originalFileName})`,
        mimeType: 'application/pdf',
        buffer: syllabusPrepared.buffer,
      });
    }
    for (const p of preparedPapers) {
      if (p.preparedPdf && p.rawBuffer) {
        pdfAttachments.push({
          paperId: p.meta.paperId,
          label: `PYQ paperId=${p.meta.paperId} Year=${p.meta.examYear || 'Unknown'} (${p.preparedPdf.originalFileName})`,
          mimeType: 'application/pdf',
          buffer: p.rawBuffer,
        });
      }
    }

    const validPaperIds = new Set(preparedPapers.map((p) => p.meta.paperId));
    const paperYearById = new Map(
      preparedPapers.map((p) => [
        p.meta.paperId,
        p.meta.examYear.trim() || 'Unknown Year',
      ])
    );

    const hasSyllabusContext =
      effectiveSyllabusText.length > 0 || Boolean(syllabusPrepared);

    const basePrompt = buildPyqAnalysisPrompt({
      subjectId: params.subjectId,
      subjectShortCode: params.subjectShortCode,
      subjectName: params.subjectName,
      analysisMode: params.analysisMode,
      syllabusText: effectiveSyllabusText,
      papers: preparedPapers.map(({ meta, preparedPdf }) => ({
        meta,
        preparedPdf,
      })),
    });

    await this.usageService.recordGeminiCall(params.userId, 1);
    const firstRawText = await geminiClient.analyzeWithDocuments({
      prompt: basePrompt,
      pdfFiles: pdfAttachments,
    });

    const firstParsed = parseGeminiJsonText(firstRawText);
    let normalized = validateAndNormalizeAnalysisPayload({
      rawJson: firstParsed,
      subjectId: params.subjectId,
      subjectShortCode: params.subjectShortCode,
      subjectName: params.subjectName,
      analysisMode: params.analysisMode,
      hasSyllabusContext,
      scannedVisualFallbackUsed: false,
      modelName: this.config.geminiModel,
      cacheKey,
      validPaperIds,
      paperYearById,
      warnings,
    });

    // 4. Scanned / Hybrid Visual Fallback:
    // If any scanned or hybrid PDF had 0 questions extracted from direct PDF input (or missed visual pages),
    // render pages cleanly into ordered PNGs via MuPDF and run vision-capable Gemini pass.
    const papersNeedingVisualFallback = preparedPapers.filter((p) => {
      if (!p.preparedPdf || !p.rawBuffer) return false;
      if (p.preparedPdf.classification === 'digital') return false;
      const extractedForPaper = normalized.questions.filter(
        (q) => q.paperId === p.meta.paperId
      );
      if (extractedForPaper.length === 0) return true;
      // For multi-page scanned papers where direct PDF returned very few questions or no diagram detections
      if (
        p.preparedPdf.classification === 'scanned' &&
        p.preparedPdf.pageCount >= 2 &&
        extractedForPaper.length < p.preparedPdf.pageCount
      ) {
        return true;
      }
      return false;
    });

    if (papersNeedingVisualFallback.length > 0) {
      const postQuota = this.usageService.checkQuota(params.userId);
      if (postQuota.allowed) {
        const pageImageGroups: {
          paperId: string;
          examYear: string;
          images: RenderedPageImage[];
        }[] = [];

        for (const paper of papersNeedingVisualFallback) {
          if (!paper.rawBuffer || !paper.preparedPdf) continue;
          const rendered = renderPdfPagesToPngBase64({
            buffer: paper.rawBuffer,
            maxPagesToRender: Math.min(paper.preparedPdf.pageCount, 12),
          });
          if (rendered.length > 0) {
            pageImageGroups.push({
              paperId: paper.meta.paperId,
              examYear: paper.meta.examYear || 'Unknown Year',
              images: rendered,
            });
          }
        }

        if (pageImageGroups.length > 0) {
          const fallbackPrompt = buildPyqAnalysisPrompt({
            subjectId: params.subjectId,
            subjectShortCode: params.subjectShortCode,
            subjectName: params.subjectName,
            analysisMode: params.analysisMode,
            syllabusText: effectiveSyllabusText,
            papers: preparedPapers.map(({ meta, preparedPdf }) => ({
              meta,
              preparedPdf,
            })),
            visualFallbackPageMode: true,
          });

          await this.usageService.recordGeminiCall(params.userId, 1);
          const secondRawText = await geminiClient.analyzeWithDocuments({
            prompt: fallbackPrompt,
            pdfFiles: syllabusPrepared
              ? [
                  {
                    paperId: 'subject_syllabus',
                    label: `Syllabus PDF (${syllabusPrepared.doc.originalFileName})`,
                    mimeType: 'application/pdf',
                    buffer: syllabusPrepared.buffer,
                  },
                ]
              : [],
            pageImages: pageImageGroups,
          });

          const secondParsed = parseGeminiJsonText(secondRawText);
          normalized = validateAndNormalizeAnalysisPayload({
            rawJson: secondParsed,
            subjectId: params.subjectId,
            subjectShortCode: params.subjectShortCode,
            subjectName: params.subjectName,
            analysisMode: params.analysisMode,
            hasSyllabusContext,
            scannedVisualFallbackUsed: true,
            modelName: this.config.geminiModel,
            cacheKey,
            validPaperIds,
            paperYearById,
            warnings: [
              ...warnings,
              'Rendered page-image Gemini vision fallback was used to inspect scanned/visual pages in original page order.',
            ],
          });
        }
      } else {
        normalized.warnings.push(
          'Scanned page-image vision fallback was skipped because daily quota limit was reached.'
        );
      }
    }

    await this.cacheService.set(cacheKey, normalized);
    return normalized;
  }

  async mapCombinedSyllabus(params: {
    userId: string;
    targets: SubjectMappingTarget[];
    manualText?: string;
    pdfFile?: UploadedFileInput;
  }): Promise<CombinedSyllabusMappingResponse> {
    if (!params.targets || params.targets.length === 0) {
      throw new PdfValidationError(
        'EMPTY_FILE',
        'At least one subject is required to map a combined semester syllabus.'
      );
    }

    let prepared: PreparedPdfDocument | undefined;
    if (params.pdfFile) {
      prepared = inspectPdfDocument({
        paperId: 'combined_syllabus',
        originalFileName: params.pdfFile.originalname || 'combined-syllabus.pdf',
        buffer: params.pdfFile.buffer,
        maxBytes: this.config.maxPdfSizeBytes,
        maxPages: Math.max(this.config.maxPagesPerAnalysis, 50),
      });
    }

    const hintText = [
      prepared?.combinedExtractedText ?? '',
      params.manualText?.trim() ?? '',
    ]
      .filter(Boolean)
      .join('\n\n');

    if (!prepared && !hintText) {
      throw new PdfValidationError(
        'EMPTY_FILE',
        'Provide a combined semester syllabus PDF or syllabus text to map.'
      );
    }

    const docHash =
      prepared?.documentHash ??
      crypto.createHash('sha256').update(hintText).digest('hex');

    const cacheKey = AnalysisCacheService.buildCacheKey({
      type: 'combined_syllabus_v1',
      model: this.config.geminiModel,
      docHash,
      targets: params.targets.map((t) => `${t.subjectId}:${t.shortCode}`),
    });

    const cached =
      await this.cacheService.get<CombinedSyllabusMappingResponse>(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }

    const quotaCheck = this.usageService.checkQuota(params.userId);
    if (!quotaCheck.allowed) {
      throw new GeminiServiceError({
        message:
          quotaCheck.reason ??
          'Gemini AI usage limit reached. Please try again later.',
        statusCode: 429,
        code: 'QUOTA_EXHAUSTED',
        quotaExhausted: true,
      });
    }

    const geminiClient = this.geminiClientFactory();
    const prompt = buildCombinedSyllabusMappingPrompt({
      targets: params.targets,
      extractedTextHint: hintText,
    });

    const attachments: GeminiFileAttachment[] = params.pdfFile
      ? [
          {
            paperId: 'combined_syllabus',
            label: `Combined Syllabus (${params.pdfFile.originalname || 'combined.pdf'})`,
            mimeType: 'application/pdf',
            buffer: params.pdfFile.buffer,
          },
        ]
      : [];

    await this.usageService.recordGeminiCall(params.userId, 1);

    let pageImages:
      | { paperId: string; examYear: string; images: RenderedPageImage[] }[]
      | undefined;
    if (prepared?.classification === 'scanned' && params.pdfFile) {
      const rendered = renderPdfPagesToPngBase64({
        buffer: params.pdfFile.buffer,
        maxPagesToRender: Math.min(prepared.pageCount, 12),
      });
      if (rendered.length > 0) {
        pageImages = [
          { paperId: 'combined_syllabus', examYear: 'Syllabus', images: rendered },
        ];
      }
    }

    const rawText = await geminiClient.analyzeWithDocuments({
      prompt,
      pdfFiles: attachments,
      pageImages,
    });

    const parsed = parseGeminiJsonText(rawText);
    const result = validateCombinedSyllabusMappingPayload({
      rawJson: parsed,
      targets: params.targets,
      modelName: this.config.geminiModel,
      extractedFullTextFallback: hintText,
    });

    await this.cacheService.set(cacheKey, result);
    return result;
  }
}
