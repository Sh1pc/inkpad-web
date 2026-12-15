/** Single source of truth for notebooks, folders and pages. */
import { buildBackup, readBackup } from '../format/backup';
import { decodePage, encodePage } from '../format/pageCodec';
import { COVER_COLORS } from '../model/color';
import { newId } from '../model/ids';
import {
  addFolder, deleteFolder, emptyLibrary, emptyPage, moveNotebooks, normalizeNotebook, parseLibrary, removeNotebooks, renameFolder,
  reorder, setPinned, updateNotebook,
} from '../model/library';
import type { Folder, LibraryIndex, Notebook, Page, PaperTemplate, Recording } from '../model/types';
import type { FileStore, FileWrite } from './fileStore';

const LIBRARY = 'library.json';
const pagePath = (id: string) => `pages/${id}.inkp`;
const assetPath = (name: string) => `assets/${name}`;
const utf8 = new TextEncoder();

export type PageEncoder = (page: Page) => Promise<Uint8Array>;

export class NotebookRepository {
  private lib: LibraryIndex = emptyLibrary();
  private loading: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  /** page saves still running, so a quick reopen never reads stale ink */
  private saves = new Map<string, Promise<void>>();

  constructor(
    private readonly store: FileStore,
    private readonly encode: PageEncoder = async (p) => encodePage(p),
    private readonly clock: () => number = Date.now,
  ) {}

  get library(): LibraryIndex {
    return this.lib;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  notebook(id: string): Notebook | undefined {
    return this.lib.notebooks.find((n) => n.id === id);
  }

  load(): Promise<void> {
    this.loading ??= this.readLibrary().catch((error: unknown) => {
      this.loading = null;
      throw error;
    });
    return this.loading;
  }

  private async readLibrary(): Promise<void> {
    const bytes = await this.store.read(LIBRARY);
    if (!bytes) return;
    try {
      this.lib = parseLibrary(new TextDecoder().decode(bytes));
    } catch (error) {
      console.error('library.json is corrupt, rebuilding', error);
      const recovered = await this.recover();
      await this.store.write([{ path: `${LIBRARY}.bak`, data: bytes }, this.indexWrite(recovered)]);
      this.lib = recovered;
    }
    this.emit();
  }

  private async recover(): Promise<LibraryIndex> {
    const pageIds = (await this.store.list('pages/')).map((p) => p.slice(6, -5));
    if (pageIds.length === 0) return emptyLibrary();
    const now = this.clock();
    const nb = normalizeNotebook({ id: newId(), title: 'Восстановленные страницы', pageIds, createdAt: now, updatedAt: now });
    return { ...emptyLibrary(), notebooks: [nb] };
  }

  private indexWrite(lib: LibraryIndex): FileWrite {
    return { path: LIBRARY, data: utf8.encode(JSON.stringify(lib)) };
  }

  /** Serialises all changes; the index and the files it refers to are saved in one transaction. */
  private commit(change: (lib: LibraryIndex) => { lib: LibraryIndex; files?: FileWrite[] }): Promise<void> {
    const run = this.queue.then(async () => {
      await this.load();
      const { lib, files = [] } = change(this.lib);
      await this.store.write([...files, this.indexWrite(lib)]);
      this.lib = lib;
      this.emit();
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private emit(): void {
    this.listeners.forEach((l) => l());
  }

  async createNotebook(title: string, template: PaperTemplate, infinite = false, folderId: string | null = null): Promise<Notebook> {
    await this.load();
    const page = emptyPage(newId(), template, infinite);
    const data = await this.encode(page);
    const now = this.clock();
    const notebook = normalizeNotebook({
      id: newId(),
      title,
      folderId,
      coverColor: COVER_COLORS[this.lib.notebooks.length % COVER_COLORS.length]!,
      template,
      pageIds: [page.id],
      createdAt: now,
      updatedAt: now,
      infinite,
    });
    await this.commit((lib) => ({
      lib: { ...lib, notebooks: [...lib.notebooks, notebook] },
      files: [{ path: pagePath(page.id), data }],
    }));
    return notebook;
  }

  /** Changes notebook fields without touching "last edited". */
  updateNotebook(id: string, patch: Partial<Omit<Notebook, 'id'>>): Promise<void> {
    return this.commit((lib) => ({ lib: updateNotebook(lib, id, (n) => ({ ...n, ...patch })) }));
  }

  deleteNotebook(id: string): Promise<void> {
    return this.deleteNotebooks([id]);
  }

  /** Deletes notebooks together with all their pages, in one transaction. */
  deleteNotebooks(ids: readonly string[]): Promise<void> {
    const set = new Set(ids);
    return this.commit((lib) => ({
      lib: removeNotebooks(lib, set),
      files: lib.notebooks
        .filter((n) => set.has(n.id))
        .flatMap((n) => n.pageIds.map((p) => ({ path: pagePath(p), data: null }))),
    }));
  }

  setPinned(ids: readonly string[], pinned: boolean): Promise<void> {
    const set = new Set(ids);
    return this.commit((lib) => ({ lib: setPinned(lib, set, pinned) }));
  }

  moveToFolder(ids: readonly string[], folderId: string | null): Promise<void> {
    const set = new Set(ids);
    return this.commit((lib) => ({ lib: moveNotebooks(lib, set, folderId) }));
  }

  async createFolder(name: string, parentId: string | null = null): Promise<Folder> {
    await this.load();
    const folder: Folder = { id: newId(), name, parentId };
    await this.commit((lib) => ({ lib: addFolder(lib, folder) }));
    return folder;
  }

  renameFolder(id: string, name: string): Promise<void> {
    return this.commit((lib) => ({ lib: renameFolder(lib, id, name) }));
  }

  /** Notebooks and subfolders of the folder move up one level; nothing is deleted. */
  deleteFolder(id: string): Promise<void> {
    return this.commit((lib) => ({ lib: deleteFolder(lib, id) }));
  }

  /** Removes one page from a notebook; a notebook always keeps at least one page. */
  deletePage(notebookId: string, pageId: string): Promise<void> {
    return this.commit((lib) => {
      const nb = lib.notebooks.find((n) => n.id === notebookId);
      if (!nb?.pageIds.includes(pageId)) return { lib };
      if (nb.pageIds.length <= 1) throw new Error('Нельзя удалить последнюю страницу');
      return {
        lib: updateNotebook(lib, notebookId, (n) => ({ ...n, pageIds: n.pageIds.filter((p) => p !== pageId), updatedAt: this.clock() })),
        files: [{ path: pagePath(pageId), data: null }],
      };
    });
  }

  movePage(notebookId: string, from: number, to: number): Promise<void> {
    return this.commit((lib) => ({
      lib: updateNotebook(lib, notebookId, (n) => ({ ...n, pageIds: reorder(n.pageIds, from, to) })),
    }));
  }

  async loadPage(pageId: string): Promise<Page> {
    await this.saves.get(pageId)?.catch(() => undefined);
    const bytes = await this.store.read(pagePath(pageId));
    if (!bytes) throw new Error(`Страница ${pageId} не найдена`);
    return decodePage(bytes);
  }

  savePage(notebookId: string, page: Page): Promise<void> {
    const save = this.writePage(notebookId, page);
    this.saves.set(page.id, save);
    return save;
  }

  private async writePage(notebookId: string, page: Page): Promise<void> {
    const data = await this.encode(page);
    await this.commit((lib) => {
      if (!lib.notebooks.some((n) => n.id === notebookId && n.pageIds.includes(page.id))) return { lib };
      return {
        lib: updateNotebook(lib, notebookId, (n) => ({ ...n, updatedAt: this.clock() })),
        files: [{ path: pagePath(page.id), data }],
      };
    });
  }

  /** Appends an empty A4 page. */
  async addPage(notebookId: string): Promise<Page> {
    await this.load();
    const nb = this.notebook(notebookId);
    if (!nb || nb.infinite) throw new Error('Нельзя добавить страницу');
    const page = emptyPage(newId(), nb.template);
    const data = await this.encode(page);
    await this.commit((lib) => ({
      lib: updateNotebook(lib, notebookId, (n) => ({ ...n, pageIds: [...n.pageIds, page.id], updatedAt: this.clock() })),
      files: [{ path: pagePath(page.id), data }],
    }));
    return page;
  }

  /** A notebook whose pages show the pages of a PDF; the file is stored once as an asset. */
  async createPdfNotebook(title: string, pdf: Uint8Array, sizes: readonly { width: number; height: number }[]): Promise<Notebook> {
    if (sizes.length === 0) throw new Error('В PDF нет страниц');
    await this.load();
    const file = `${newId()}.pdf`;
    const pages: Page[] = sizes.map(({ width, height }, i) => ({
      ...emptyPage(newId(), 'BLANK'),
      width,
      height,
      background: { pdfFile: file, pdfPageIndex: i, imageFile: null },
    }));
    const writes = await Promise.all(pages.map(async (p) => ({ path: pagePath(p.id), data: await this.encode(p) })));
    const now = this.clock();
    const notebook = normalizeNotebook({
      id: newId(),
      title,
      coverColor: COVER_COLORS[this.lib.notebooks.length % COVER_COLORS.length]!,
      template: 'BLANK',
      pageIds: pages.map((p) => p.id),
      createdAt: now,
      updatedAt: now,
    });
    await this.commit((lib) => ({
      lib: { ...lib, notebooks: [...lib.notebooks, notebook] },
      files: [{ path: assetPath(file), data: pdf }, ...writes],
    }));
    return notebook;
  }

  /** Stores the PDF shown beside a notebook. */
  setSidePdf(notebookId: string, pdf: Uint8Array): Promise<void> {
    const file = `${newId()}.pdf`;
    return this.commit((lib) => ({
      lib: updateNotebook(lib, notebookId, (n) => ({ ...n, sidePdf: file })),
      files: [{ path: assetPath(file), data: pdf }],
    }));
  }

  /** Bytes of an audio asset (lecture recording). */
  async readAsset(name: string): Promise<Uint8Array | null> {
    await this.load();
    return this.store.read(assetPath(name));
  }

  /** Adds a lecture recording and its audio file in one transaction. */
  addRecording(notebookId: string, recording: Recording, audio: Uint8Array): Promise<void> {
    return this.commit((lib) => {
      if (!lib.notebooks.some((n) => n.id === notebookId)) return { lib };
      return {
        lib: updateNotebook(lib, notebookId, (n) => ({
          ...n,
          recordings: [...n.recordings, recording],
          updatedAt: this.clock(),
        })),
        files: [{ path: assetPath(recording.file), data: audio }],
      };
    });
  }

  /** Removes a recording and its audio (unless another notebook uses the same file). Strokes stay. */
  deleteRecording(notebookId: string, recordingId: string): Promise<void> {
    return this.commit((lib) => {
      const recording = lib.notebooks.find((n) => n.id === notebookId)?.recordings.find((r) => r.id === recordingId);
      if (!recording) return { lib };
      const next = updateNotebook(lib, notebookId, (n) => ({
        ...n,
        recordings: n.recordings.filter((r) => r.id !== recordingId),
        updatedAt: this.clock(),
      }));
      const stillUsed = next.notebooks.some((n) => n.recordings.some((r) => r.file === recording.file));
      return { lib: next, files: stillUsed ? [] : [{ path: assetPath(recording.file), data: null }] };
    });
  }

  /** `unsaved` pages (still only in memory) replace what is on disk. */
  async exportBackup(unsaved: readonly Page[] = []): Promise<Uint8Array> {
    await this.load();
    const files = new Map<string, Uint8Array>();
    for (const path of [...(await this.store.list('pages/')), ...(await this.store.list('assets/'))]) {
      const data = await this.store.read(path);
      if (data) files.set(path, data);
    }
    for (const page of unsaved) files.set(`pages/${page.id}.inkp`, encodePage(page));
    return buildBackup(this.lib, files);
  }

  /** Adds everything from a .inkpad file as copies; returns the number of notebooks added. */
  async importBackup(bytes: Uint8Array): Promise<number> {
    const bundle = readBackup(bytes);
    await this.commit((lib) => ({
      lib: {
        ...lib,
        notebooks: [...lib.notebooks, ...bundle.library.notebooks],
        folders: [...lib.folders, ...bundle.library.folders],
      },
      files: [...bundle.files].map(([path, data]) => ({ path, data })),
    }));
    return bundle.library.notebooks.length;
  }
}
