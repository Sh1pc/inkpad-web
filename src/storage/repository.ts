/** Single source of truth for notebooks, folders and pages. */
import { buildBackup, readBackup } from '../format/backup';
import { decodePage, encodePage } from '../format/pageCodec';
import { COVER_COLORS } from '../model/color';
import { newId } from '../model/ids';
import { emptyLibrary, emptyPage, normalizeNotebook, parseLibrary, updateNotebook } from '../model/library';
import type { LibraryIndex, Notebook, Page, PaperTemplate, Recording } from '../model/types';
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
    return this.commit((lib) => ({
      lib: { ...lib, notebooks: lib.notebooks.filter((n) => n.id !== id) },
      files: (lib.notebooks.find((n) => n.id === id)?.pageIds ?? []).map((p) => ({ path: pagePath(p), data: null })),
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

  async exportBackup(): Promise<Uint8Array> {
    await this.load();
    const files = new Map<string, Uint8Array>();
    for (const path of [...(await this.store.list('pages/')), ...(await this.store.list('assets/'))]) {
      const data = await this.store.read(path);
      if (data) files.set(path, data);
    }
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
