/** Pure, immutable operations on the library index. */
import { PAGE_HEIGHT, PAGE_WIDTH, type Folder, type LibraryIndex, type Notebook, type Page, type PaperTemplate, type Recording } from './types';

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

const wholeMillis = (r: Recording): Recording => ({
  ...r,
  startedAt: Math.round(r.startedAt),
  durationMs: Math.round(r.durationMs),
  marks: Object.fromEntries(Object.entries(r.marks ?? {}).map(([id, ms]) => [id, Math.round(ms)])),
});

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
      const nb = normalizeNotebook(n);
      return { ...nb, recordings: nb.recordings.map(wholeMillis) };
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

/** Notebooks to show: the current folder, or every notebook whose title matches the search. */
export function visibleNotebooks(lib: LibraryIndex, folderId: string | null, query: string): Notebook[] {
  const q = query.trim().toLowerCase();
  const list = q ? lib.notebooks.filter((n) => n.title.toLowerCase().includes(q)) : lib.notebooks.filter((n) => n.folderId === folderId);
  return sortNotebooks(list);
}

export function subfolders(lib: LibraryIndex, parentId: string | null): Folder[] {
  return lib.folders.filter((f) => f.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

/** Breadcrumbs from the top level down to `folderId` (cycle-safe). */
export function folderPath(lib: LibraryIndex, folderId: string | null): Folder[] {
  const path: Folder[] = [];
  const seen = new Set<string>();
  let id = folderId;
  while (id && !seen.has(id)) {
    seen.add(id);
    const f = lib.folders.find((x) => x.id === id);
    if (!f) break;
    path.unshift(f);
    id = f.parentId;
  }
  return path;
}

export const addFolder = (lib: LibraryIndex, folder: Folder): LibraryIndex => ({ ...lib, folders: [...lib.folders, folder] });

export const renameFolder = (lib: LibraryIndex, id: string, name: string): LibraryIndex => ({
  ...lib,
  folders: lib.folders.map((f) => (f.id === id ? { ...f, name } : f)),
});

/** Deleting a folder keeps its notebooks and subfolders: they move up one level. */
export function deleteFolder(lib: LibraryIndex, id: string): LibraryIndex {
  const parentId = lib.folders.find((f) => f.id === id)?.parentId ?? null;
  return {
    ...lib,
    folders: lib.folders.filter((f) => f.id !== id).map((f) => (f.parentId === id ? { ...f, parentId } : f)),
    notebooks: lib.notebooks.map((n) => (n.folderId === id ? { ...n, folderId: parentId } : n)),
  };
}

export function moveNotebooks(lib: LibraryIndex, ids: ReadonlySet<string>, folderId: string | null): LibraryIndex {
  return { ...lib, notebooks: lib.notebooks.map((n) => (ids.has(n.id) ? { ...n, folderId } : n)) };
}

export function setPinned(lib: LibraryIndex, ids: ReadonlySet<string>, pinned: boolean): LibraryIndex {
  return { ...lib, notebooks: lib.notebooks.map((n) => (ids.has(n.id) ? { ...n, pinned } : n)) };
}

export function removeNotebooks(lib: LibraryIndex, ids: ReadonlySet<string>): LibraryIndex {
  return { ...lib, notebooks: lib.notebooks.filter((n) => !ids.has(n.id)) };
}

/** Moves the item at `from` to `to` (index after removal); returns a new array. */
export function reorder<T>(items: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return [...items];
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved as T);
  return next;
}
