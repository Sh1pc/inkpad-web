/** PDF file → new notebook, one page per PDF page. */
import type { Notebook } from '../model/types';
import type { NotebookRepository } from '../storage/repository';
import { pdfPageSize } from './pageSize';
import { openPdf, pdfSizes } from './pdfjs';

/** Reads a picked file and checks that it opens as a PDF. */
export async function readPdfFile(file: File): Promise<{ bytes: Uint8Array; sizes: { width: number; height: number }[] }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await openPdf(bytes).catch((error: unknown) => {
    console.error('PDF open failed', error);
    throw new Error('Не удалось открыть этот PDF');
  });
  try {
    return { bytes, sizes: await pdfSizes(doc) };
  } finally {
    void doc.destroy();
  }
}

export async function importPdf(repo: NotebookRepository, file: File): Promise<Notebook> {
  const { bytes, sizes } = await readPdfFile(file);
  const title = file.name.replace(/\.pdf$/i, '').slice(0, 120) || 'Импорт';
  return repo.createPdfNotebook(title, bytes, sizes.map((s) => pdfPageSize(s.width, s.height)));
}
