/** An open notebook: pages in memory, undo/redo and deferred autosave. */
import type { Notebook, Page } from '../model/types';
import type { NotebookRepository } from '../storage/repository';
import { applyCommand, invert, type EditCommand } from './commands';
import { failing } from './failing';
import { emptyStack, forgetPage, push, redo, undo, type UndoStack } from './undoStack';

const SAVE_DELAY = 800;
/** After a failed save (no space, storage busy) try again this often, so the ink is not left only in memory. */
export const RETRY_DELAY = 5000;

export class DocumentSession {
  private stack: UndoStack = emptyStack;
  private dirty = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private held = false;
  private listeners = new Set<() => void>();
  private saving: Promise<void> = Promise.resolve();
  /** Last save failure, shown to the user; cleared by the next successful save. */
  saveError: string | null = null;

  private constructor(
    readonly repo: NotebookRepository,
    readonly notebookId: string,
    private pageList: readonly Page[],
    private known: Notebook,
  ) {}

  static async open(repo: NotebookRepository, notebookId: string): Promise<DocumentSession> {
    await repo.load();
    // a session that still holds unsaved ink must not be replaced by the older copy on disk
    const unsaved = failing.get().find((s) => s.notebookId === notebookId && s.repo === repo);
    if (unsaved) {
      await unsaved.flush();
      if (unsaved.saveError) return unsaved;
    }
    const nb = repo.notebook(notebookId);
    if (!nb) throw new Error('Тетрадь не найдена');
    const pages = await Promise.all(nb.pageIds.map((id) => repo.loadPage(id)));
    return new DocumentSession(repo, notebookId, pages, nb);
  }

  get notebook(): Notebook {
    this.known = this.repo.notebook(this.notebookId) ?? this.known;
    return this.known;
  }
  get pages(): readonly Page[] {
    return this.pageList;
  }
  get canUndo(): boolean {
    return this.stack.done.length > 0;
  }
  get canRedo(): boolean {
    return this.stack.undone.length > 0;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** The only way to change strokes: records history and schedules a save. */
  commit(pageId: string, cmd: EditCommand): void {
    const before = cmd.type === 'add' ? undefined : this.pageList.find((p) => p.id === pageId)?.strokes;
    this.stack = push(this.stack, { pageId, cmd, before });
    this.applyTo(pageId, (p) => applyCommand(p, cmd));
  }

  undo(): void {
    const [stack, e] = undo(this.stack);
    this.stack = stack;
    if (e) this.applyTo(e.pageId, (p) => (e.before ? { ...p, strokes: e.before } : applyCommand(p, invert(e.cmd))));
  }

  redo(): void {
    const [stack, e] = redo(this.stack);
    this.stack = stack;
    if (e) this.applyTo(e.pageId, (p) => applyCommand(p, e.cmd));
  }

  async addPage(): Promise<void> {
    const page = await this.repo.addPage(this.notebookId);
    this.pageList = [...this.pageList, page];
    this.emit();
  }

  async deletePage(pageId: string): Promise<void> {
    await this.repo.deletePage(this.notebookId, pageId);
    this.dirty.delete(pageId);
    this.stack = forgetPage(this.stack, pageId);
    this.syncPages();
  }

  async movePage(from: number, to: number): Promise<void> {
    await this.repo.movePage(this.notebookId, from, to);
    this.syncPages();
  }

  /** Re-orders the in-memory pages to match the index after a structural change. */
  private syncPages(): void {
    const byId = new Map(this.pageList.map((p) => [p.id, p]));
    this.pageList = this.notebook.pageIds.flatMap((id) => {
      const page = byId.get(id);
      return page ? [page] : [];
    });
    this.emit();
  }

  /** While the pen is down nothing is saved, to keep the main thread free. */
  hold(held: boolean): void {
    this.held = held;
    if (!held && this.dirty.size > 0) this.schedule();
    else if (held) this.cancelTimer();
  }

  flush(): Promise<void> {
    this.cancelTimer();
    this.saving = this.saving.then(() => this.save());
    return this.saving;
  }

  private async save(): Promise<void> {
    let failed = false;
    for (const id of [...this.dirty]) {
      // a page or notebook deleted meanwhile has nothing to save
      const page = this.repo.notebook(this.notebookId) && this.pageList.find((p) => p.id === id);
      this.dirty.delete(id);
      if (!page) continue;
      try {
        await this.repo.savePage(this.notebookId, page);
      } catch (error) {
        console.error('Save failed', error);
        this.dirty.add(id);
        failed = true;
      }
    }
    if (failed) {
      this.setError('Не удалось сохранить. Проверьте свободное место.');
      if (!this.held && this.timer === null) this.timer = setTimeout(() => void this.flush(), RETRY_DELAY);
    } else if (this.saveError) this.setError(null);
  }

  private setError(error: string | null): void {
    this.saveError = error;
    failing.set((list) => [...list.filter((s) => s !== this), ...(error ? [this] : [])]);
    this.emit();
  }

  private applyTo(pageId: string, change: (page: Page) => Page): void {
    this.pageList = this.pageList.map((p) => (p.id === pageId ? change(p) : p));
    this.dirty.add(pageId);
    if (!this.held) this.schedule();
    this.emit();
  }

  private schedule(): void {
    this.cancelTimer();
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY);
  }

  private cancelTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private emit(): void {
    this.listeners.forEach((l) => l());
  }
}
