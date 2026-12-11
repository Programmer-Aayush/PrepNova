import crypto from 'node:crypto';
import * as mupdf from 'mupdf';

import type { InspectedPdfPage, PdfClassification, PreparedPdfDocument } from '../types.js';

export class PdfValidationError extends Error {
  readonly code:
    | 'INVALID_HEADER'
    | 'PASSWORD_PROTECTED'
    | 'EMPTY_FILE'
    | 'TOO_LARGE'
    | 'CORRUPTED_PDF'
    | 'TOO_MANY_PAGES';

  constructor(
    code: PdfValidationError['code'],
    message: string
  ) {
    super(message);
    this.name = 'PdfValidationError';
    this.code = code;
  }
}

export function computeSha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function validatePdfBufferBasic(
  buffer: Buffer,
  fileName: string,
  maxBytes: number
): void {
  if (!buffer || buffer.length === 0) {
    throw new PdfValidationError(
      'EMPTY_FILE',
      `Uploaded file "${fileName}" is empty.`
    );
  }
  if (buffer.length > maxBytes) {
    throw new PdfValidationError(
      'TOO_LARGE',
      `"${fileName}" exceeds the backend maximum PDF size limit (${Math.round(maxBytes / (1024 * 1024))} MB).`
    );
  }
  const head = buffer.subarray(0, 1024).toString('latin1');
  if (!head.includes('%PDF-')) {
    throw new PdfValidationError(
      'INVALID_HEADER',
      `"${fileName}" is not a valid PDF document (missing %PDF header).`
    );
  }
  const inspectChunk =
    buffer.length <= 512 * 1024
      ? buffer.toString('latin1')
      : `${buffer.subarray(0, 131072).toString('latin1')}\n${buffer.subarray(buffer.length - 131072).toString('latin1')}`;
  if (/\/Encrypt\b/.test(inspectChunk)) {
    throw new PdfValidationError(
      'PASSWORD_PROTECTED',
      `"${fileName}" is password-protected or encrypted. Please upload an unlocked PDF.`
    );
  }
}

/**
 * Uses MuPDF to inspect page count, selectable text per page, and whether pages contain
 * images/drawings, classifying the PDF into 'digital', 'scanned', or 'hybrid'.
 */
export function inspectPdfDocument(params: {
  paperId: string;
  originalFileName: string;
  buffer: Buffer;
  maxBytes: number;
  maxPages: number;
}): PreparedPdfDocument {
  validatePdfBufferBasic(
    params.buffer,
    params.originalFileName,
    params.maxBytes
  );

  let doc: mupdf.PDFDocument | mupdf.Document;
  try {
    doc = mupdf.Document.openDocument(params.buffer, 'application/pdf');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to parse PDF.';
    throw new PdfValidationError(
      'CORRUPTED_PDF',
      `Could not open "${params.originalFileName}": ${message}`
    );
  }

  try {
    if (doc.needsPassword()) {
      throw new PdfValidationError(
        'PASSWORD_PROTECTED',
        `"${params.originalFileName}" requires a password. Please remove encryption before uploading.`
      );
    }

    const pageCount = doc.countPages();
    if (pageCount <= 0) {
      throw new PdfValidationError(
        'CORRUPTED_PDF',
        `"${params.originalFileName}" has 0 readable pages.`
      );
    }
    if (pageCount > params.maxPages) {
      throw new PdfValidationError(
        'TOO_MANY_PAGES',
        `"${params.originalFileName}" has ${pageCount} pages, exceeding the free-tier limit of ${params.maxPages} pages per analysis.`
      );
    }

    const pages: InspectedPdfPage[] = [];
    let textPageCount = 0;
    let scannedPageCount = 0;
    let visualElementCount = 0;

    for (let idx = 0; idx < pageCount; idx += 1) {
      const page = doc.loadPage(idx);
      const rawText = page.toStructuredText('preserve-whitespace').asText().trim();
      const textLength = rawText.replace(/\s+/g, '').length;

      let hasImageOrGraphics = false;
      try {
        const jsonStr = page.toStructuredText('preserve-images').asJSON();
        const parsed = JSON.parse(jsonStr) as {
          blocks?: { type?: string }[];
        };
        if (
          Array.isArray(parsed.blocks) &&
          parsed.blocks.some((b) => b.type === 'image')
        ) {
          hasImageOrGraphics = true;
        }
      } catch {
        // Fallback heuristic using PDF operator stream when available
      }

      if (!hasImageOrGraphics) {
        const bbox = page.getBounds();
        const area = Math.max(1, (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]));
        if (textLength < 50 && area > 1000) {
          hasImageOrGraphics = true;
        }
      }

      if (hasImageOrGraphics) {
        visualElementCount += 1;
      }
      if (textLength >= 40) {
        textPageCount += 1;
      } else {
        scannedPageCount += 1;
      }

      pages.push({
        pageNumber: idx + 1,
        extractedText: rawText,
        textLength,
        hasVisualContent: hasImageOrGraphics,
      });
    }

    let classification: PdfClassification = 'digital';
    if (textPageCount === 0 || scannedPageCount > textPageCount) {
      classification = textPageCount === 0 ? 'scanned' : 'hybrid';
    } else if (visualElementCount > 0 || scannedPageCount > 0) {
      classification = 'hybrid';
    }

    const combinedExtractedText = pages
      .filter((p) => p.extractedText.length > 0)
      .map((p) => `--- Page ${p.pageNumber} ---\n${p.extractedText}`)
      .join('\n\n');

    return {
      paperId: params.paperId,
      originalFileName: params.originalFileName,
      documentHash: computeSha256Hex(params.buffer),
      byteSize: params.buffer.length,
      pageCount,
      classification,
      pages,
      combinedExtractedText,
    };
  } finally {
    try {
      doc.destroy();
    } catch {
      // Ignore cleanup error
    }
  }
}
