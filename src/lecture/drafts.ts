import type { Recording } from '../model/types';
import type { NotebookRepository, RecordingDraft } from '../storage/repository';

const lockName = (id: string) => `inkpad-recording-${id}`;
const STALE_MS = 30_000;

export function holdRecording(id: string): () => void {
  let release = () => {};
  if (typeof navigator !== 'undefined' && navigator.locks) {
    const held = new Promise<void>((resolve) => (release = resolve));
    navigator.locks.request(lockName(id), () => held).catch(() => undefined);
  }
  return () => release();
}

export async function isRecordingNow(draft: RecordingDraft): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.locks) return Date.now() - draft.savedAt < STALE_MS;
  return navigator.locks.request(lockName(draft.recording.id), { ifAvailable: true }, async (lock) => lock === null);
}

export class DraftWriter {
  private pending: Blob[] = [];
  private queue: Promise<void> = Promise.resolve();
  private seq = 0;
  private latest: Recording;

  constructor(
    private readonly repo: Pick<NotebookRepository, 'saveDraft'>,
    private readonly notebookId: string,
    recording: Omit<Recording, 'marks' | 'durationMs'>,
  ) {
    this.latest = { ...recording, marks: {}, durationMs: 0 };
  }

  add(chunk: Blob, marks: Recording['marks'], elapsedMs: number): void {
    this.pending.push(chunk);
    this.latest = { ...this.latest, marks, durationMs: Math.max(this.latest.durationMs, elapsedMs) };
    this.queue = this.queue.then(() => this.flush()).catch((error: unknown) => console.warn('Recording chunk is kept in memory', error));
  }

  settled(): Promise<void> {
    return this.queue;
  }

  private async flush(): Promise<void> {
    const blobs = [...this.pending];
    if (blobs.length === 0) return;
    const recording = this.latest;
    const bytes = new Uint8Array(await new Blob(blobs).arrayBuffer());
    await this.repo.saveDraft({ notebookId: this.notebookId, recording, savedAt: Date.now() }, this.seq, bytes);
    this.seq++;
    this.pending.splice(0, blobs.length);
  }
}
