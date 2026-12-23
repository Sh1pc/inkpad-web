/** Which notebook has the send dialog / the side PDF open, and the mark being placed between the PDF and the notes. */
import { linkFile } from '../../model/pdfLinks';
import type { Notebook, PdfLink } from '../../model/types';
import { repository } from '../../state/services';
import { createStore } from '../../state/store';

export interface PdfSpot {
  readonly pdfPage: number;
  readonly pdfY: number;
  readonly file: string;
}

export interface DocUi {
  readonly sendFor: string | null;
  readonly pdfFor: string | null;
  readonly linking: 'pdf' | PdfSpot | null;
  readonly activeLink: string | null;
  readonly jump: PdfSpot | null;
}

export const docUi = createStore<DocUi>({ sendFor: null, pdfFor: null, linking: null, activeLink: null, jump: null });

export const report = (what: string) => (error: unknown) => {
  console.error(what, error);
  window.alert(what);
};

export function openPdfAt(notebook: Notebook, link: PdfLink): void {
  const file = linkFile(notebook, link);
  if (!file) return;
  docUi.set((s) => ({ ...s, pdfFor: notebook.id, linking: null, activeLink: link.id, jump: { file, pdfPage: link.pdfPage, pdfY: link.pdfY } }));
  if (file !== notebook.sidePdf) repository.showSidePdf(notebook.id, file).catch(report('Не удалось открыть этот PDF'));
}
