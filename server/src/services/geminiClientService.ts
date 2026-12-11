import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI, createPartFromUri } from '@google/genai';

import {
  isUsableGeminiApiKey,
  normalizeEnvSecret,
  sanitizeSecretFromText,
} from './configService.js';
import type { RenderedPageImage } from '../types.js';

export class GeminiServiceError extends Error {
  readonly statusCode: number;
  readonly code:
    | 'MISSING_API_KEY'
    | 'INVALID_API_KEY'
    | 'QUOTA_EXHAUSTED'
    | 'SERVICE_UNAVAILABLE'
    | 'MALFORMED_RESPONSE'
    | 'GEMINI_ERROR';
  readonly quotaExhausted: boolean;

  constructor(params: {
    message: string;
    statusCode: number;
    code: GeminiServiceError['code'];
    quotaExhausted?: boolean;
  }) {
    super(params.message);
    this.name = 'GeminiServiceError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.quotaExhausted = Boolean(params.quotaExhausted);
  }
}

export interface GeminiFileAttachment {
  paperId: string;
  label: string;
  mimeType: 'application/pdf';
  buffer: Buffer;
}

export interface GeminiClientLike {
  analyzeWithDocuments(params: {
    prompt: string;
    pdfFiles: GeminiFileAttachment[];
    pageImages?: {
      paperId: string;
      examYear: string;
      images: RenderedPageImage[];
    }[];
  }): Promise<string>;
}

const INLINE_PDF_SAFE_BYTES = 14 * 1024 * 1024;

export function classifyGeminiError(
  err: unknown,
  secrets: string[] = []
): GeminiServiceError {
  if (err instanceof GeminiServiceError) {
    return err;
  }

  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : typeof (err as { message?: unknown })?.message === 'string'
          ? (err as { message: string }).message
          : 'Gemini request failed.';
  const cleanMsg = sanitizeSecretFromText(rawMsg, secrets);
  const status =
    typeof (err as { status?: unknown })?.status === 'number'
      ? ((err as { status: number }).status)
      : typeof (err as { code?: unknown })?.code === 'number'
        ? ((err as { code: number }).code)
        : 500;

  if (
    status === 429 ||
    /429|RESOURCE_EXHAUSTED|quota|rate limit|Too Many Requests/i.test(cleanMsg)
  ) {
    return new GeminiServiceError({
      message: 'Gemini AI usage limit reached. Please try again later.',
      statusCode: 429,
      code: 'QUOTA_EXHAUSTED',
      quotaExhausted: true,
    });
  }

  if (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|invalid api key|api key expired|reported as leaked|permission denied|unregistered caller/i.test(
      cleanMsg
    )
  ) {
    if (
      status === 400 &&
      !/API_KEY|api key|permission|caller|leaked|expired/i.test(cleanMsg)
    ) {
      return new GeminiServiceError({
        message: `Gemini rejected request format: ${cleanMsg}`,
        statusCode: 400,
        code: 'GEMINI_ERROR',
      });
    }
    return new GeminiServiceError({
      message:
        'Server Gemini API key is missing, invalid, expired, or restricted. Check GEMINI_API_KEY in server/.env.',
      statusCode: 502,
      code: 'INVALID_API_KEY',
    });
  }

  if (status === 503 || status === 504 || /unavailable|timeout/i.test(cleanMsg)) {
    return new GeminiServiceError({
      message:
        'Google Gemini service is temporarily unavailable. Please try again shortly or use offline local analysis.',
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
    });
  }

  return new GeminiServiceError({
    message: `Gemini analysis error: ${cleanMsg}`,
    statusCode: 502,
    code: 'GEMINI_ERROR',
  });
}

export class OfficialGeminiClient implements GeminiClientLike {
  private readonly ai: GoogleGenAI;
  private readonly modelName: string;
  private readonly apiKeyForSanitizing: string;

  constructor(apiKey: string, modelName: string) {
    const cleanKey = normalizeEnvSecret(apiKey);
    if (!isUsableGeminiApiKey(cleanKey)) {
      throw new GeminiServiceError({
        message:
          'GEMINI_API_KEY is missing or still set to a placeholder on the backend server. Add a real Google AI Studio / Gemini API key in server/.env.',
        statusCode: 503,
        code: 'MISSING_API_KEY',
      });
    }
    this.apiKeyForSanitizing = cleanKey;
    this.modelName = modelName;
    this.ai = new GoogleGenAI({ apiKey: cleanKey });
  }

  async analyzeWithDocuments(params: {
    prompt: string;
    pdfFiles: GeminiFileAttachment[];
    pageImages?: {
      paperId: string;
      examYear: string;
      images: RenderedPageImage[];
    }[];
  }): Promise<string> {
    const uploadedRemoteFiles: string[] = [];
    const tempLocalPaths: string[] = [];

    try {
      const contentParts: unknown[] = [];

      const totalPdfBytes = params.pdfFiles.reduce(
        (sum, f) => sum + f.buffer.length,
        0
      );

      for (const file of params.pdfFiles) {
        contentParts.push(`Document Reference: ${file.label}`);
        if (
          totalPdfBytes <= INLINE_PDF_SAFE_BYTES &&
          file.buffer.length <= 8 * 1024 * 1024
        ) {
          contentParts.push({
            inlineData: {
              mimeType: file.mimeType,
              data: file.buffer.toString('base64'),
            },
          });
        } else {
          // Upload via Gemini Files API for larger PDFs and clean up in finally{}
          const tmpFile = path.join(
            os.tmpdir(),
            `pyq_gemini_${crypto.randomUUID()}.pdf`
          );
          await fs.writeFile(tmpFile, file.buffer);
          tempLocalPaths.push(tmpFile);

          const uploaded = await this.ai.files.upload({
            file: tmpFile,
            config: {
              mimeType: file.mimeType,
              displayName: file.label.slice(0, 80),
            },
          });

          if (uploaded.name) {
            uploadedRemoteFiles.push(uploaded.name);
          }
          if (uploaded.uri) {
            contentParts.push(
              createPartFromUri(
                uploaded.uri,
                uploaded.mimeType || 'application/pdf'
              )
            );
          }
        }
      }

      if (params.pageImages && params.pageImages.length > 0) {
        for (const group of params.pageImages) {
          for (const pageImg of group.images) {
            contentParts.push(
              `Rendered PDF Image -> paperId="${group.paperId}", examYear="${group.examYear}", pageNumber=${pageImg.pageNumber}`
            );
            contentParts.push({
              inlineData: {
                mimeType: pageImg.mimeType,
                data: pageImg.base64Data,
              },
            });
          }
        }
      }

      contentParts.push(params.prompt);

      const response = await this.ai.models.generateContent({
        model: this.modelName,
        contents: contentParts as Parameters<
          typeof this.ai.models.generateContent
        >[0]['contents'],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      });

      const text = response.text ?? '';
      if (!text.trim()) {
        throw new GeminiServiceError({
          message: 'Gemini returned an empty response body.',
          statusCode: 502,
          code: 'MALFORMED_RESPONSE',
        });
      }

      return text;
    } catch (error) {
      throw classifyGeminiError(error, [this.apiKeyForSanitizing]);
    } finally {
      // Immediately clean up temporary remote Gemini files per privacy rules
      await Promise.allSettled(
        uploadedRemoteFiles.map((fileName) =>
          this.ai.files.delete({ name: fileName })
        )
      );
      await Promise.allSettled(tempLocalPaths.map((p) => fs.unlink(p)));
    }
  }
}
