/** pdf.js, loaded only when a PDF is first needed. The legacy build runs on iPadOS 16. */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

export type { PDFDocumentProxy };

const MAX_PIXELS = 16_000_000;
let library: Promise<typeof import('pdfjs-dist')> | null = null;

function pdfjs() {
  library ??= (import('pdfjs-dist/legacy/build/pdf.mjs') as Promise<typeof import('pdfjs-dist')>).then(
    (lib) => {
      lib.GlobalWorkerOptions.workerSrc = workerUrl;
      return lib;
    },
    (error: unknown) => {
      library = null;
      throw error;
    },
  );
  return library;
}

export async function openPdf(data: Uint8Array): Promise<PDFDocumentProxy> {
  const lib = await pdfjs();
  return lib.getDocument({
    data: data.slice(), // pdf.js takes the buffer away to its worker
    standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`,
    isEvalSupported: false,
  }).promise;
}

/** Sizes of all pages in PDF points, rotation applied. */
export async function pdfSizes(doc: PDFDocumentProxy): Promise<{ width: number; height: number }[]> {
  const sizes = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { width, height } = (await doc.getPage(n)).getViewport({ scale: 1 });
    sizes.push({ width, height });
  }
  return sizes;
}

/** Renders a page (0-based) on white, `widthPx` wide. The caller releases the canvas. */
export async function renderPdfPage(doc: PDFDocumentProxy, index: number, widthPx: number): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(index + 1);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(widthPx / base.width, Math.sqrt(MAX_PIXELS / (base.width * base.height)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D недоступен');
  await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
  return canvas;
}
