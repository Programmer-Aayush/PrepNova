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
import { ExtractionStatus } from '@/types/planner';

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
  extractedText?: string;
  extractionStatus?: ExtractionStatus;
  extractionMessage?: string;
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

  try {
    const extraction = extractTextFromPdfBytes(params.bytes);

    if (!extraction.isLikelyScanned && extraction.text.length > 0) {
      return {
        fileName: params.originalFileName,
        localFileUri: persistentUri,
        fileSize: params.bytes.length,
        pageCount: extraction.pageCount,
        extractedText: extraction.text,
        extractionStatus: 'extraction_completed',
        extractionMessage: `Extracted text from ${extraction.pageCount || 1} page(s). Review and edit below if needed.`,
      };
    }

    // Little or no selectable text -> treat as likely scanned PDF and attempt local OCR.
    params.onProgress?.({
      status: 'ocr_processing',
      message: 'Little selectable text found. Running scanned PDF OCR...',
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
      extractedText: extraction.text,
      extractionStatus: ocrResult.status,
      extractionMessage: ocrResult.message,
    };
  } catch {
    return {
      fileName: params.originalFileName,
      localFileUri: persistentUri,
      fileSize: params.bytes.length,
      pageCount: 0,
      extractedText: '',
      extractionStatus: 'extraction_failed',
      extractionMessage:
        'Automatic text extraction failed for this PDF. You can retry extraction or enter text manually below.',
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
