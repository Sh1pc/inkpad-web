/** Lecture recording for one open notebook: records, links new strokes to time, plays back. */
import type { EditCommand } from '../history/commands';
import { newId } from '../model/ids';
import type { Recording } from '../model/types';
import type { NotebookRepository } from '../storage/repository';
import { DraftWriter, holdRecording } from './drafts';
import { marksFor, seekFor } from './marks';
import { LecturePlayer } from './player';
import { extensionFor, LectureRecorder, micErrorMessage } from './recorder';

const TICK_MS = 500;

export class LectureController {
  readonly player = new LecturePlayer();
  private readonly recorder = new LectureRecorder(
    () => void this.interrupted(),
    (chunk) => this.draft?.writer.add(chunk, this.marks, this.recorder.elapsedMs),
  );
  private draft: { readonly id: string; readonly file: string; readonly writer: DraftWriter; readonly release: () => void } | null = null;
  private readonly listeners = new Set<() => void>();
  private marks: Record<string, number> = {};
  private ticker: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private disposed = false;
  private unsaved: readonly { recording: Recording; bytes: Uint8Array; release(): void }[] = [];
  /** file name of the recording the player holds */
  private loadedFile: string | null = null;
  private loadToken = 0;
  private selectedId: string | null = null;
  /** playback panel open: taps on linked strokes seek */
  private listenOn = false;
  /** last user-facing error, cleared by the next action */
  error: string | null = null;

  constructor(
    private readonly repo: NotebookRepository,
    private readonly notebookId: string,
  ) {
    this.player.subscribe(() => this.emit());
  }

  get recordings(): readonly Recording[] {
    return this.repo.notebook(this.notebookId)?.recordings ?? [];
  }

  get recording(): boolean {
    return this.recorder.active;
  }

  get elapsedMs(): number {
    return this.recorder.elapsedMs;
  }

  get listening(): boolean {
    return this.listenOn;
  }

  /** The recording shown in the playback panel: the chosen one, else the latest. */
  get selected(): Recording | null {
    return this.recordings.find((r) => r.id === this.selectedId) ?? this.recordings.at(-1) ?? null;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private emit(): void {
    this.listeners.forEach((l) => l());
  }

  dismissError(): void {
    this.error = null;
    this.emit();
    void this.store();
  }

  private async interrupted(): Promise<void> {
    if (this.busy) return;
    await this.toggleRecording();
    this.error ??= 'Запись прервана системой. Всё, что успело записаться, сохранено.';
    this.emit();
  }

  setListening(on: boolean): void {
    this.listenOn = on;
    if (!on) this.player.pause();
    this.emit();
  }

  /** Start or stop recording. Strokes drawn meanwhile are linked to this recording. */
  async toggleRecording(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      if (this.recorder.active) await this.finish();
      else await this.begin();
    } finally {
      this.busy = false;
      this.emit();
    }
  }

  private async begin(): Promise<void> {
    this.error = null;
    try {
      await this.recorder.start();
      if (this.disposed) return void (await this.recorder.stop());
      this.marks = {};
      const id = newId();
      const file = `${id}.${extensionFor(this.recorder.mimeType)}`;
      const writer = new DraftWriter(this.repo, this.notebookId, { id, file, startedAt: this.recorder.startedAtMs });
      this.draft = { id, file, writer, release: holdRecording(id) };
      this.ticker = setInterval(() => this.emit(), TICK_MS);
    } catch (error) {
      console.error('Recording failed', error);
      this.error = micErrorMessage(error);
    }
  }

  private async finish(): Promise<void> {
    this.stopTicker();
    const startedAt = this.recorder.startedAtMs;
    const take = await this.recorder.stop();
    if (!take) return;
    const draft = this.draft;
    this.draft = null;
    if (!draft) return;
    const recording: Recording = {
      id: draft.id,
      file: draft.file,
      startedAt,
      durationMs: take.durationMs,
      marks: this.marks,
    };
    this.marks = {};
    const bytes = new Uint8Array(await take.blob.arrayBuffer());
    await draft.writer.settled();
    this.unsaved = [...this.unsaved, { recording, bytes, release: draft.release }];
    await this.store();
  }

  private async store(): Promise<void> {
    const takes = this.unsaved;
    if (takes.length === 0) return;
    this.unsaved = [];
    try {
      for (const take of takes) {
        await this.repo.addRecording(this.notebookId, take.recording, take.bytes);
        take.release();
        this.selectedId = take.recording.id;
      }
    } catch (error) {
      console.error('Saving recording failed', error);
      const saved = new Set(this.recordings.map((r) => r.id));
      this.unsaved = [...takes.filter((t) => !saved.has(t.recording.id)), ...this.unsaved];
      this.error = 'Запись лекции пока только в памяти. Освободите место и нажмите сюда, чтобы сохранить ещё раз.';
    }
    this.emit();
  }

  private stopTicker(): void {
    if (this.ticker !== null) clearInterval(this.ticker);
    this.ticker = null;
  }

  /** Called for every stroke commit; only `add` creates new ink. */
  onCommit(cmd: EditCommand): void {
    if (!this.recorder.active || cmd.type !== 'add') return;
    this.marks = { ...this.marks, ...marksFor(cmd.strokes, this.recorder.startedAtMs) };
  }

  /** A tap on a stroke in playback mode: returns true when it was taken (no ink is started). */
  tapStroke(strokeId: string): boolean {
    if (!this.listenOn) return false;
    const hit = seekFor(this.recordings, strokeId);
    if (!hit) return false;
    this.selectedId = hit.recording.id;
    void this.playAt(hit.recording, hit.offsetMs, true);
    return true;
  }

  /** Play/pause for the selected recording. */
  async togglePlay(): Promise<void> {
    const rec = this.selected;
    if (!rec) return;
    if (this.loadedFile === rec.file) return this.player.toggle();
    await this.playAt(rec, 0, true);
  }

  /** Chooses a recording in the list and loads it, without starting playback. */
  async select(id: string): Promise<void> {
    this.selectedId = id;
    const rec = this.selected;
    if (rec) await this.playAt(rec, 0, false);
    this.emit();
  }

  private async playAt(rec: Recording, offsetMs: number, autoplay: boolean): Promise<void> {
    const token = ++this.loadToken;
    try {
      if (this.loadedFile !== rec.file) {
        const bytes = await this.repo.readAsset(rec.file);
        if (token !== this.loadToken) return; // a newer choice won
        if (!bytes) throw new Error(`Нет файла ${rec.file}`);
        this.player.load(rec.file, bytes);
        this.loadedFile = rec.file;
      }
      this.player.seek(offsetMs);
      if (autoplay) this.player.play();
    } catch (error) {
      console.error('Playback failed', error);
      this.error = 'Не удалось открыть запись.';
    }
    this.emit();
  }

  async deleteRecording(id: string): Promise<void> {
    const rec = this.recordings.find((r) => r.id === id);
    if (rec && this.loadedFile === rec.file) {
      this.player.release();
      this.loadedFile = null;
    }
    if (this.selectedId === id) this.selectedId = null;
    await this.repo.deleteRecording(this.notebookId, id);
    if (this.recordings.length === 0) this.listenOn = false;
    this.emit();
  }

  /** Editor closed: a recording in progress is saved, the player is freed. */
  async dispose(): Promise<void> {
    this.disposed = true;
    if (this.recorder.active) await this.finish();
    this.stopTicker();
    this.player.release();
    this.listeners.clear();
  }
}
