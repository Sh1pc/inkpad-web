import type { Notebook, Page, PdfLink, SidePdf } from './types';

export const sidePdfList = (n: Notebook): readonly SidePdf[] => {
  const list = n.sidePdfs ?? [];
  return !n.sidePdf || list.some((p) => p.file === n.sidePdf) ? list : [{ file: n.sidePdf }, ...list];
};

export const linkFile = (n: Notebook, link: PdfLink): string | null => (link.file === undefined || link.file === null ? n.sidePdf : link.file || null);

const pinned = (n: Notebook): Notebook => ({
  ...n,
  sidePdfs: sidePdfList(n),
  pdfLinks: n.pdfLinks.map((l) => (l.file ?? null) === null ? { ...l, file: linkFile(n, l) } : l),
});

export function withSidePdf(n: Notebook, file: string, name: string): Notebook {
  const known = pinned(n);
  const linked = new Set(known.pdfLinks.map((l) => l.file));
  const kept = known.sidePdfs!.filter((p, _, all) => p.file !== n.sidePdf || linked.has(p.file) || all.length > 1);
  return { ...known, sidePdf: file, sidePdfs: [...kept, { file, name }] };
}

export const withSidePdfShown = (n: Notebook, file: string): Notebook =>
  n.sidePdf === file || !sidePdfList(n).some((p) => p.file === file) ? n : { ...pinned(n), sidePdf: file };

export const withoutPageLinks = (n: Notebook, pageId: string): Notebook => ({ ...n, pdfLinks: n.pdfLinks.filter((l) => l.pageId !== pageId) });

export const placeOnPage = (page: Page, x: number, y: number): { x: number; y: number } => {
  if (page.width <= 0 || page.height <= 0) return { x, y };
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  return { x: clamp(x, page.width * 0.88), y: clamp(y, page.height * 0.97) };
};
