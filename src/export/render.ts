/** Pages → files. Always light paper and the real ink colours. */
import { drawPaper, paperColor } from '../engine/paper';
import { paintStroke } from '../engine/strokePainter';
import { release } from '../engine/tileCache';
import { isInfinite } from '../model/library';
import type { Page } from '../model/types';
import type { RenderPicture } from '../pdf/pageImages';
import { buildPdf, type PdfImagePage } from './pdfWriter';
import { safeFileName } from './range';
import { exportRegion, pdfSize, rasterScale } from './region';

export type ExportFormat = 'pdf' | 'png' | 'jpeg';

export interface ExportJob {
  readonly title: string;
  readonly pages: readonly Page[];
  /** 0-based indices of the pages to export */
  readonly indices: readonly number[];
  readonly format: ExportFormat;
}

const SCALE = 2;
const MAX_SIDE = 4096;
const QUALITY = 0.9;

async function renderPage(page: Page, pictures: RenderPicture): Promise<HTMLCanvasElement> {
  const r = exportRegion(page);
  const s = rasterScale(r, SCALE, MAX_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor((r.right - r.left) * s));
  canvas.height = Math.max(1, Math.floor((r.bottom - r.top) * s));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен');
  // a background that fails to render fails the export: better than silently sending a blank page
  const picture = page.background ? await pictures(page.background, canvas.width) : null;
  ctx.fillStyle = paperColor(false);
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(s, s);
  ctx.translate(-r.left, -r.top);
  if (picture) {
    ctx.drawImage(picture, 0, 0, page.width, page.height);
    picture.close?.();
  } else drawPaper(ctx, page.template, r, false, !isInfinite(page));
  for (const stroke of page.strokes) paintStroke(ctx, stroke, false);
  return canvas;
}

function toBytes(canvas: HTMLCanvasElement, type: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('Не удалось создать картинку'));
      blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject);
    }, type, QUALITY);
  });
}

/** One PDF, or one picture per page. */
export async function exportFiles(job: ExportJob, pictures: RenderPicture, progress: (done: number) => void = () => {}): Promise<File[]> {
  const name = safeFileName(job.title);
  const type = job.format === 'png' ? 'image/png' : 'image/jpeg';
  const images: File[] = [];
  const pdfPages: PdfImagePage[] = [];
  // one page at a time: canvas memory is scarce on iPad
  for (const [n, index] of job.indices.entries()) {
    const page = job.pages[index];
    if (!page) continue;
    const canvas = await renderPage(page, pictures);
    try {
      const data = await toBytes(canvas, type);
      if (job.format === 'pdf') {
        pdfPages.push({ jpeg: data, pixelWidth: canvas.width, pixelHeight: canvas.height, ...pdfSize(exportRegion(page)) });
      } else {
        const suffix = job.pages.length > 1 ? `_${index + 1}` : '';
        images.push(new File([data], `${name}${suffix}.${job.format === 'png' ? 'png' : 'jpg'}`, { type }));
      }
    } finally {
      release(canvas);
    }
    progress(n + 1);
  }
  if (job.format !== 'pdf') return images;
  return [new File([buildPdf(pdfPages)], `${name}.pdf`, { type: 'application/pdf' })];
}
