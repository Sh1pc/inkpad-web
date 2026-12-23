/** Microphone capture with MediaRecorder. iOS Safari records audio/mp4; Chromium prefers webm. */

/** Preferred first. */
const MIME_CANDIDATES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'] as const;

/** First candidate the browser can encode, or null (the browser then picks its own). */
export function pickMimeType(isSupported: (type: string) => boolean): string | null {
  return MIME_CANDIDATES.find((t) => isSupported(t)) ?? null;
}

/** Extension of the stored asset for a recording made with this MIME type. */
export const extensionFor = (mime: string): 'mp4' | 'webm' => (mime.startsWith('audio/webm') ? 'webm' : 'mp4');

/** MIME type to play an asset back with, from its file name. */
export const mimeOfFile = (name: string): string => (name.endsWith('.webm') ? 'audio/webm' : 'audio/mp4');

/** A message the student can act on, instead of the raw browser error. */
export function micErrorMessage(error: unknown): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  if (error instanceof Error && error.message === 'unsupported') return 'Запись недоступна: нужен HTTPS и поддержка записи в этом браузере.';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Нет доступа к микрофону. Разрешите микрофон для этого сайта в настройках Safari и попробуйте снова.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Микрофон не найден.';
  if (name === 'NotReadableError') return 'Микрофон занят другим приложением. Закройте его и попробуйте снова.';
  return 'Не удалось начать запись. Попробуйте ещё раз.';
}

export interface Take {
  readonly blob: Blob;
  readonly mime: string;
  readonly durationMs: number;
}

const CHUNK_MS = 5000;
const now = () => Math.round(performance.timeOrigin + performance.now());

export class LectureRecorder {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private mime = '';
  /** Same clock as stroke timestamps (performance.timeOrigin + event time). */
  private startedAt = 0;
  private endedAt: number | null = null;

  constructor(
    private readonly onInterrupted: () => void = () => {},
    private readonly onChunk: (chunk: Blob) => void = () => {},
  ) {}

  get mimeType(): string {
    return this.mime;
  }

  /** Time of the first sample, on the stroke clock; valid while active. */
  get startedAtMs(): number {
    return this.startedAt;
  }

  get active(): boolean {
    return this.recorder !== null;
  }

  get elapsedMs(): number {
    return this.active ? (this.endedAt ?? now()) - this.startedAt : 0;
  }

  async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('unsupported');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try {
      const mime = pickMimeType((t) => MediaRecorder.isTypeSupported(t));
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size === 0) return;
        chunks.push(e.data);
        this.onChunk(e.data);
      };
      recorder.onstop = () => {
        if (this.recorder !== recorder) return;
        this.endedAt = now();
        this.onInterrupted();
      };
      recorder.start(CHUNK_MS);
      this.chunks = chunks;
      this.mime = recorder.mimeType || mime || 'audio/mp4';
      this.recorder = recorder;
      this.startedAt = now();
      this.endedAt = null;
      this.stream = stream;
    } catch (error) {
      stream.getTracks().forEach((t) => t.stop());
      throw error;
    }
  }

  /** Ends the recording and returns it; null when nothing was being recorded. */
  stop(): Promise<Take | null> {
    const recorder = this.recorder;
    if (!recorder) return Promise.resolve(null);
    const durationMs = this.elapsedMs;
    const chunks = this.chunks;
    const mime = this.mime;
    const stream = this.stream;
    this.recorder = null;
    this.stream = null;
    return new Promise((resolve) => {
      recorder.onstop = () => {
        stream?.getTracks().forEach((t) => t.stop());
        resolve({ blob: new Blob(chunks, { type: mime }), mime, durationMs });
      };
      if (recorder.state === 'inactive') recorder.onstop(new Event('stop'));
      else recorder.stop();
    });
  }
}
