/** Connects page backgrounds to the files in storage. */
import { release } from '../engine/tileCache';
import type { NotebookRepository } from '../storage/repository';
import { PageImages, type Picture, type RenderPicture } from './pageImages';
import { openPdf, renderPdfPage, type PDFDocumentProxy } from './pdfjs';

const OPEN_DOCUMENTS = 2;
const PREVIEW_WIDTH = 310;

export function createPictureRenderer(repo: NotebookRepository): { render: RenderPicture; close(): void } {
  const documents = new Map<string, Promise<PDFDocumentProxy>>();
  const destroy = (doc: Promise<PDFDocumentProxy>) => void doc.then((d) => d.destroy()).catch(() => undefined);

  const read = async (name: string) => {
    const bytes = await repo.readAsset(name);
    if (!bytes) throw new Error(`Файл ${name} не найден`);
    return bytes;
  };

  const document_ = (name: string) => {
    let doc = documents.get(name);
    if (!doc) {
      doc = read(name).then(openPdf);
      doc.catch(() => documents.delete(name));
      documents.set(name, doc);
      if (documents.size > OPEN_DOCUMENTS) {
        const [oldest, old] = documents.entries().next().value!;
        documents.delete(oldest);
        destroy(old);
      }
    }
    return doc;
  };

  return {
    async render(ref, widthPx) {
      if (ref.imageFile) return createImageBitmap(new Blob([new Uint8Array(await read(ref.imageFile))]));
      if (!ref.pdfFile) throw new Error('У страницы нет фона');
      const canvas = await renderPdfPage(await document_(ref.pdfFile), ref.pdfPageIndex ?? 0, widthPx);
      try {
        return await createImageBitmap(canvas);
      } finally {
        release(canvas);
      }
    },
    close() {
      documents.forEach(destroy);
      documents.clear();
    },
  };
}

async function preview(picture: Picture): Promise<Picture> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(PREVIEW_WIDTH, picture.width);
  canvas.height = Math.max(1, Math.round((canvas.width * picture.height) / picture.width));
  canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height);
  try {
    return await createImageBitmap(canvas);
  } finally {
    release(canvas);
  }
}

/** The cache the editor draws from. */
export function createBackgrounds(repo: NotebookRepository): PageImages {
  const renderer = createPictureRenderer(repo);
  return new PageImages(renderer.render, { preview, onDispose: renderer.close });
}
