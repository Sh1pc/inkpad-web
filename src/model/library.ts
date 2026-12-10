/** Pure, immutable operations on the library index. */
import { PAGE_HEIGHT, PAGE_WIDTH, type LibraryIndex, type Notebook, type Page, type PaperTemplate } from './types';

export const emptyLibrary = (): LibraryIndex => ({ version: 1, notebooks: [], folders: [] });

export function emptyPage(id: string, template: PaperTemplate, infinite = false): Page {
  return {
    id,
    width: infinite ? 0 : PAGE_WIDTH,
    height: infinite ? 0 : PAGE_HEIGHT,
    template,
    strokes: [],
    background: null,
  };
}

export const isInfinite = (p: Page): boolean => p.width <= 0 || p.height <= 0;

/** Fills in defaults for missing fields; unknown fields are kept as they are. */
export function normalizeNotebook(raw: Partial<Notebook> & Pick<Notebook, 'id' | 'pageIds'>): Notebook {
  return {
    title: '',
    folderId: null,
    coverColor: 0xff007aff | 0,
    template: 'LINED',
    createdAt: 0,
    updatedAt: 0,
    infinite: false,
    pageTitles: {},
    recordings: [],
    sidePdf: null,
    pdfLinks: [],
    pinned: false,
    lockedZoom: null,
    ...raw,
  };
}

export function parseLibrary(json: string): LibraryIndex {
  const raw = JSON.parse(json) as Partial<LibraryIndex>;
  if (typeof raw !== 'object' || raw === null || !Array.isArray(raw.notebooks ?? [])) {
    throw new Error('Повреждён library.json');
  }
  return {
    ...raw,
    version: raw.version ?? 1,
    notebooks: (raw.notebooks ?? []).map((n) => {
      if (typeof n?.id !== 'string' || !Array.isArray(n.pageIds)) throw new Error('Повреждён library.json');
      return normalizeNotebook(n);
    }),
    folders: (raw.folders ?? []).map((f) => ({ ...f, parentId: f.parentId ?? null })),
  };
}

export function updateNotebook(lib: LibraryIndex, id: string, change: (n: Notebook) => Notebook): LibraryIndex {
  return { ...lib, notebooks: lib.notebooks.map((n) => (n.id === id ? change(n) : n)) };
}

/** Pinned first, then most recently edited. */
export function sortNotebooks(list: readonly Notebook[]): Notebook[] {
  return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
}
