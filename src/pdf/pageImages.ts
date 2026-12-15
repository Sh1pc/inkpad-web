/**
 * Pictures for page backgrounds (PDF pages, images) with an LRU cache. Port of share/BackgroundCache.kt.
 * `get` never blocks: it returns the best picture available and renders in the background.
 * Visible pages are never evicted, and a small preview is kept for evicted ones,
 * so a page that comes back on screen is not blank while it is rendered again.
 */
import type { BackgroundRef } from '../model/types';

export type Picture = CanvasImageSource & { readonly width: number; readonly height: number; close?(): void };
export type RenderPicture = (ref: BackgroundRef, widthPx: number) => Promise<Picture>;

export interface PageImagesOptions {
  readonly limitBytes?: number;
  /** makes the small preview */
  readonly preview?: (picture: Picture) => Promise<Picture>;
  readonly onError?: (error: unknown) => void;
  readonly onDispose?: () => void;
}

interface Entry {
  readonly picture: Picture;
  readonly width: number;
}

const LIMIT_BYTES = 128 * 1024 * 1024;
const MAX_PENDING = 8;
const MAX_PREVIEWS = 80;

export const backgroundKey = (r: BackgroundRef): string => `${r.pdfFile}#${r.pdfPageIndex}#${r.imageFile}`;
const bytes = (p: Picture) => p.width * p.height * 4;

export class PageImages {
  private full = new Map<string, Entry>();
  private previews = new Map<string, Picture>();
  private pending = new Map<string, { ref: BackgroundRef; width: number }>();
  private visible = new Set<string>();
  /** what was last asked for each page, so a dropped request can be made again once it is on screen */
  private wanted = new Map<string, { ref: BackgroundRef; width: number }>();
  private listeners = new Set<(ref: BackgroundRef) => void>();
  private inFlight: string | null = null;
  private disposed = false;

  constructor(private readonly render: RenderPicture, private readonly options: PageImagesOptions = {}) {}

  subscribe(listener: (ref: BackgroundRef) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  keepVisible(refs: readonly BackgroundRef[]): void {
    this.visible = new Set(refs.map(backgroundKey));
    // a tile drawn earlier will not call get() again: ask for what is on screen and still missing
    for (const key of this.visible) {
      const want = this.wanted.get(key);
      if (!want || this.pending.has(key)) continue;
      if ((this.full.get(key)?.width ?? 0) < want.width) this.request(key, want.ref, want.width);
    }
  }

  get(ref: BackgroundRef, widthPx: number): Picture | null {
    const key = backgroundKey(ref);
    this.wanted.set(key, { ref, width: widthPx });
    const hit = this.full.get(key);
    if (hit) {
      this.full.delete(key);
      this.full.set(key, hit);
    }
    if (!hit || hit.width < widthPx) this.request(key, ref, widthPx);
    return hit?.picture ?? this.previews.get(key) ?? null;
  }

  dispose(): void {
    this.disposed = true;
    this.pending.clear();
    this.wanted.clear();
    this.listeners.clear();
    this.full.forEach((e) => e.picture.close?.());
    this.previews.forEach((p) => p.close?.());
    this.full.clear();
    this.previews.clear();
    this.options.onDispose?.();
  }

  private request(key: string, ref: BackgroundRef, width: number): void {
    if (this.disposed || key === this.inFlight) return;
    this.pending.delete(key);
    this.pending.set(key, { ref, width });
    // after fast scrolling only the newest requests matter; pages on screen are never dropped,
    // and a dropped one is asked again by keepVisible when it comes back
    for (const old of this.pending.keys()) {
      if (this.pending.size <= MAX_PENDING) break;
      if (!this.visible.has(old)) this.pending.delete(old);
    }
    if (this.inFlight === null) void this.drain();
  }

  private async drain(): Promise<void> {
    for (;;) {
      const queued = [...this.pending.keys()];
      // newest first, pages on screen before the rest
      const key = queued.filter((k) => this.visible.has(k)).pop() ?? queued.pop();
      if (key === undefined || this.disposed) break;
      const { ref, width } = this.pending.get(key)!;
      this.pending.delete(key);
      this.inFlight = key;
      try {
        const picture = await this.render(ref, width);
        if (this.disposed) picture.close?.();
        else {
          await this.store(key, picture, width);
          this.listeners.forEach((l) => l(ref));
        }
      } catch (error) {
        // nothing is cached, so the next draw tries again (not every frame)
        this.wanted.delete(key);
        (this.options.onError ?? ((e) => console.error('Background render failed', e)))(error);
      }
      this.inFlight = null;
    }
    this.inFlight = null;
  }

  private async store(key: string, picture: Picture, width: number): Promise<void> {
    if (this.options.preview && !this.previews.has(key)) {
      this.previews.set(key, await this.options.preview(picture));
      if (this.previews.size > MAX_PREVIEWS) this.drop(this.previews, this.previews.keys().next().value!, (p) => p);
    }
    this.drop(this.full, key, (e) => e.picture);
    this.full.set(key, { picture, width });
    let total = [...this.full.values()].reduce((sum, e) => sum + bytes(e.picture), 0);
    for (const [other, e] of this.full) {
      if (total <= (this.options.limitBytes ?? LIMIT_BYTES)) break;
      if (other === key || this.visible.has(other)) continue;
      total -= bytes(e.picture);
      this.drop(this.full, other, (x) => x.picture);
    }
  }

  private drop<T>(map: Map<string, T>, key: string, picture: (value: T) => Picture): void {
    const value = map.get(key);
    if (value === undefined) return;
    picture(value).close?.();
    map.delete(key);
  }
}
