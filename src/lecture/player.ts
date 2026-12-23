/** One lecture recording at a time, with seek and speed. Wraps an <audio> element. */
import { mimeOfFile } from './recorder';

export class LecturePlayer {
  private readonly audio = new Audio();
  private url: string | null = null;
  private readonly listeners = new Set<() => void>();

  constructor() {
    const notify = () => this.listeners.forEach((l) => l());
    for (const type of ['timeupdate', 'play', 'pause', 'ended', 'loadedmetadata', 'ratechange'] as const) {
      this.audio.addEventListener(type, notify);
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  get playing(): boolean {
    return !this.audio.paused;
  }

  get positionMs(): number {
    return Math.round(this.audio.currentTime * 1000);
  }

  /** Chromium reports Infinity for some webm files; the caller then uses the stored duration. */
  get durationMs(): number {
    return Number.isFinite(this.audio.duration) ? Math.round(this.audio.duration * 1000) : 0;
  }

  get speed(): number {
    return this.audio.playbackRate;
  }

  get loaded(): boolean {
    return this.url !== null;
  }

  load(file: string, bytes: Uint8Array): void {
    const speed = this.speed;
    this.revoke();
    this.url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeOfFile(file) }));
    this.audio.src = this.url;
    this.setSpeed(speed);
  }

  play(): void {
    void this.audio.play().catch((error: unknown) => console.error('Playback failed', error));
  }

  pause(): void {
    this.audio.pause();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  seek(ms: number): void {
    this.audio.currentTime = Math.max(0, ms) / 1000;
  }

  setSpeed(speed: number): void {
    this.audio.defaultPlaybackRate = speed;
    this.audio.playbackRate = speed;
  }

  release(): void {
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.revoke();
  }

  private revoke(): void {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }
}
