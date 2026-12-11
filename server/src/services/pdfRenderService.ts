import * as mupdf from 'mupdf';

import type { RenderedPageImage } from '../types.js';

/**
 * Renders specific or all pages of a PDF buffer into ordered PNG base64 images
 * for Gemini vision fallback when direct PDF parsing misses scanned text or diagrams.
 */
export function renderPdfPagesToPngBase64(params: {
  buffer: Buffer;
  pageNumbers?: number[];
  scale?: number;
  maxPagesToRender?: number;
}): RenderedPageImage[] {
  const doc = mupdf.Document.openDocument(params.buffer, 'application/pdf');
  try {
    const totalPages = doc.countPages();
    const scale = params.scale ?? 1.75;
    const cap = params.maxPagesToRender ?? totalPages;

    const targetPages =
      params.pageNumbers && params.pageNumbers.length > 0
        ? params.pageNumbers.filter((n) => n >= 1 && n <= totalPages)
        : Array.from({ length: totalPages }, (_, i) => i + 1);

    const rendered: RenderedPageImage[] = [];
    for (const pageNumber of targetPages.slice(0, cap)) {
      const page = doc.loadPage(pageNumber - 1);
      const pixmap = page.toPixmap(
        mupdf.Matrix.scale(scale, scale),
        mupdf.ColorSpace.DeviceRGB,
        false,
        true
      );
      try {
        const pngUint8 = pixmap.asPNG();
        rendered.push({
          pageNumber,
          mimeType: 'image/png',
          base64Data: Buffer.from(pngUint8).toString('base64'),
        });
      } finally {
        pixmap.destroy();
      }
    }

    return rendered;
  } finally {
    try {
      doc.destroy();
    } catch {
      // Ignore cleanup errors
    }
  }
}
