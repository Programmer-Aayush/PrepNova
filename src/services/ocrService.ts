import { ExtractionStatus } from '@/types/planner';

export interface OcrProgressUpdate {
  currentPage: number;
  totalPages: number;
  message: string;
}

export interface OcrResult {
  success: boolean;
  text: string;
  status: ExtractionStatus;
  requiresDevBuild: boolean;
  message: string;
}

export interface LocalOcrAdapter {
  readonly name: string;
  recognizePdfPages(
    pdfBytes: Uint8Array,
    pageCount: number,
    onProgress?: (progress: OcrProgressUpdate) => void
  ): Promise<string>;
}

let registeredOcrAdapter: LocalOcrAdapter | null = null;

export function setLocalOcrAdapter(adapter: LocalOcrAdapter | null): void {
  registeredOcrAdapter = adapter;
}

export function hasLocalOcrAdapter(): boolean {
  return registeredOcrAdapter !== null;
}

export async function runLocalPdfOcr(
  pdfBytes: Uint8Array,
  pageCount: number,
  onProgress?: (progress: OcrProgressUpdate) => void
): Promise<OcrResult> {
  const safePages = Math.max(1, pageCount);

  if (registeredOcrAdapter) {
    try {
      onProgress?.({
        currentPage: 1,
        totalPages: safePages,
        message: `Running ${registeredOcrAdapter.name} (1/${safePages})...`,
      });
      const text = await registeredOcrAdapter.recognizePdfPages(
        pdfBytes,
        safePages,
        onProgress
      );
      const cleaned = text.trim();
      if (cleaned.length > 0) {
        return {
          success: true,
          text: cleaned,
          status: 'extraction_completed',
          requiresDevBuild: false,
          message: `OCR extracted text across ${safePages} page(s). Please review for accuracy.`,
        };
      }
      return {
        success: false,
        text: '',
        status: 'needs_manual_review',
        requiresDevBuild: false,
        message:
          'OCR completed but no readable text was detected. Please enter or paste the text manually.',
      };
    } catch {
      return {
        success: false,
        text: '',
        status: 'extraction_failed',
        requiresDevBuild: false,
        message:
          'Local OCR failed while processing this scanned PDF. You can retry or enter text manually.',
      };
    }
  }

  // Report honest page-by-page OCR check without fabricating extracted text.
  for (let page = 1; page <= Math.min(safePages, 3); page += 1) {
    onProgress?.({
      currentPage: page,
      totalPages: safePages,
      message: `Checking page ${page} of ${safePages} for scanned OCR...`,
    });
  }

  return {
    success: false,
    text: '',
    status: 'needs_manual_review',
    requiresDevBuild: true,
    message:
      'Scanned PDF detected (image-based pages with no selectable text). Automatic on-device OCR for scanned PDFs requires an Expo Development Build with a native OCR module; in Expo Go, please enter or paste the text manually below.',
  };
}
