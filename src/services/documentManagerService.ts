import { runLocalPdfOcr } from '@/services/ocrService';
import { extractTextFromPdfBytes } from '@/services/pdfExtractionService';
import {
  pickAndValidatePdfFile,
  validatePdfBytes,
} from '@/services/pdfPickerService';
import {
  deletePersistentPdf,
  readPdfBytesFromStorage,
  savePdfToPersistentStorage,
} from '@/services/pdfStorageService';
import {
  ExtractionStatus,
  PdfClassification,
} from '@/types/planner';

export interface DocumentExtractionProgress {
  status: ExtractionStatus;
  message: string;
}

export interface ProcessedPdfOutcome {
  canceled?: boolean;
  error?: string;
  fileName?: string;
  localFileUri?: string;
  fileSize?: number;
  pageCount?: number;
  documentHash?: string;
  pdfClassification?: PdfClassification;
  extractedText?: string;
  extractionStatus?: ExtractionStatus;
  extractionMessage?: string;
}

/**
 * Computes a deterministic fingerprint over the full byte stream (Hermes-safe).
 */
export function computeBytesFingerprint(bytes: Uint8Array): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (bytes[i] + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `pdf_${bytes.length.toString(16)}_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export async function processPdfBytesForDocument(params: {
  subjectId: string;
  docId: string;
  originalFileName: string;
  bytes: Uint8Array;
  sourceUri?: string;
  previousFileUri?: string;
  onProgress?: (progress: DocumentExtractionProgress) => void;
}): Promise<ProcessedPdfOutcome> {
  const validation = validatePdfBytes(params.bytes, params.originalFileName);
  if (!validation.valid) {
    return { error: validation.error ?? 'Invalid PDF file.' };
  }

  params.onProgress?.({
    status: 'pdf_selected',
    message: `Selected ${params.originalFileName}. Saving locally...`,
  });

  const persistentUri = await savePdfToPersistentStorage(
    params.subjectId,
    params.docId,
    params.bytes,
    params.sourceUri
  );

  // Safely clean up replaced file only after the new file is saved.
  if (
    params.previousFileUri &&
    params.previousFileUri !== persistentUri
  ) {
    deletePersistentPdf(params.previousFileUri);
  }

  params.onProgress?.({
    status: 'extracting_text',
    message: 'Extracting readable text from PDF...',
  });

  // Yield briefly so UI renders status transition cleanly.
  await new Promise((resolve) => setTimeout(resolve, 10));

  const documentHash = computeBytesFingerprint(params.bytes);

  try {
    const extraction = extractTextFromPdfBytes(params.bytes);
    const pdfClassification: PdfClassification = extraction.isLikelyScanned
      ? 'scanned'
      : extraction.hasEmbeddedImages
        ? 'hybrid'
        : 'digital';

    if (!extraction.isLikelyScanned && extraction.text.length > 0) {
      return {
        fileName: params.originalFileName,
        localFileUri: persistentUri,
        fileSize: params.bytes.length,
        pageCount: extraction.pageCount,
        documentHash,
        pdfClassification,
        extractedText: extraction.text,
        extractionStatus: 'extraction_completed',
        extractionMessage:
          pdfClassification === 'hybrid'
            ? `Hybrid PDF (${extraction.pageCount || 1} page(s)): selectable text extracted & embedded diagrams detected. Use AI analysis for full diagram reading.`
            : `Digital PDF: extracted text from ${extraction.pageCount || 1} page(s). Review or analyze with AI.`,
      };
    }

    // Little or no selectable text -> treat as scanned PDF; attempt optional local OCR if configured, otherwise save cleanly for Gemini Vision analysis.
    params.onProgress?.({
      status: 'ocr_processing',
      message: 'Image/scanned PDF detected. Checking local OCR & preparing PDF...',
    });

    const ocrResult = await runLocalPdfOcr(
      params.bytes,
      extraction.pageCount || 1,
      (ocrProgress) => {
        params.onProgress?.({
          status: 'ocr_processing',
          message: ocrProgress.message,
        });
      }
    );

    if (ocrResult.success && ocrResult.text) {
      return {
        fileName: params.originalFileName,
        localFileUri: persistentUri,
        fileSize: params.bytes.length,
        pageCount: extraction.pageCount || 1,
        documentHash,
        pdfClassification: 'scanned',
        extractedText: ocrResult.text,
        extractionStatus: ocrResult.status,
        extractionMessage: ocrResult.message,
      };
    }

    return {
      fileName: params.originalFileName,
      localFileUri: persistentUri,
      fileSize: params.bytes.length,
      pageCount: extraction.pageCount || 1,
      documentHash,
      pdfClassification: 'scanned',
      extractedText: extraction.text,
      extractionStatus: 'pdf_selected',
      extractionMessage:
        'Scanned/image PDF saved locally! Tap "Analyze PYQs with AI" to read scanned pages & diagrams automatically, or add optional text notes.',
    };
  } catch {
    return {
      fileName: params.originalFileName,
      localFileUri: persistentUri,
      fileSize: params.bytes.length,
      pageCount: 0,
      documentHash,
      pdfClassification: 'scanned',
      extractedText: '',
      extractionStatus: 'extraction_failed',
      extractionMessage:
        'Local text extraction could not parse this PDF, but the file is saved locally for AI visual analysis or manual text entry.',
    };
  }
}

export async function pickAndProcessPdfDocument(params: {
  subjectId: string;
  docId: string;
  previousFileUri?: string;
  onProgress?: (progress: DocumentExtractionProgress) => void;
}): Promise<ProcessedPdfOutcome> {
  const picked = await pickAndValidatePdfFile();
  if (picked.canceled) {
    return { canceled: true };
  }
  if (picked.error || !picked.file) {
    return { error: picked.error ?? 'Could not open PDF file.' };
  }

  return processPdfBytesForDocument({
    subjectId: params.subjectId,
    docId: params.docId,
    originalFileName: picked.file.name,
    bytes: picked.file.bytes,
    sourceUri: picked.file.uri,
    previousFileUri: params.previousFileUri,
    onProgress: params.onProgress,
  });
}

export async function retryStoredPdfExtraction(params: {
  subjectId: string;
  docId: string;
  originalFileName: string;
  localFileUri: string;
  onProgress?: (progress: DocumentExtractionProgress) => void;
}): Promise<ProcessedPdfOutcome> {
  const bytes = await readPdfBytesFromStorage(params.localFileUri);
  if (!bytes) {
    return {
      error:
        'Stored PDF file could not be read from device storage. Please re-upload the PDF.',
    };
  }

  return processPdfBytesForDocument({
    subjectId: params.subjectId,
    docId: params.docId,
    originalFileName: params.originalFileName,
    bytes,
    sourceUri: params.localFileUri,
    onProgress: params.onProgress,
  });
}
