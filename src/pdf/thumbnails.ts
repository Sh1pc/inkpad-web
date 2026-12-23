import type { BackgroundRef } from '../model/types';
import { release } from '../engine/tileCache';
import type { NotebookRepository } from '../storage/repository';
import { createPictureRenderer } from './backgrounds';
import { backgroundKey } from './pageImages';

const WIDTH = 240;
const LIMIT = 120;
const IDLE_MS = 8000;

export class Thumbnails {
  private readonly ready = new Map<string, HTMLCanvasElement>();
  private readonly renderer;
  private queue: Promise<unknown> = Promise.resolve();
  private idle: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly repo: NotebookRepository) {
    this.renderer = createPictureRenderer(repo);
  }

  get(ref: BackgroundRef): HTMLCanvasElement | null {
    return this.ready.get(backgroundKey(ref)) ?? null;
  }

  load(ref: BackgroundRef, wanted: () => boolean): Promise<HTMLCanvasElement | null> {
    const run = this.queue.then(async () => {
      if (!wanted()) return null;
      return this.get(ref) ?? this.keep(ref, await this.make(ref));
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private keep(ref: BackgroundRef, canvas: HTMLCanvasElement): HTMLCanvasElement {
    this.ready.set(backgroundKey(ref), canvas);
    if (this.ready.size > LIMIT) {
      const [key, oldest] = this.ready.entries().next().value!;
      this.ready.delete(key);
      release(oldest);
    }
    return canvas;
  }

  private async make(ref: BackgroundRef): Promise<HTMLCanvasElement> {
    const file = ref.pdfFile ?? ref.imageFile;
    if (!file) throw new Error('У страницы нет фона');
    const index = ref.pdfPageIndex ?? 0;
    const saved = await this.repo.readThumb(file, index);
    if (saved) {
      try {
        return shrink(await createImageBitmap(new Blob([new Uint8Array(saved)])));
      } catch (error) {
        console.warn('Saved thumbnail is unreadable', error);
      }
    }
    const canvas = shrink((await this.renderer.render(ref, WIDTH)) as ImageBitmap);
    this.closeWhenIdle();
    canvas.toBlob((blob) => {
      if (!blob) return;
      blob.arrayBuffer().then((b) => this.repo.saveThumb(file, index, new Uint8Array(b))).catch((e: unknown) => console.warn('Thumbnail not saved', e));
    }, 'image/jpeg', 0.85);
    return canvas;
  }

  private closeWhenIdle(): void {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      this.queue = this.queue.then(() => this.renderer.close());
    }, IDLE_MS);
  }
}

function shrink(picture: ImageBitmap): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(WIDTH, picture.width);
  canvas.height = Math.max(1, Math.round((canvas.width * picture.height) / picture.width));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  }
  picture.close();
  return canvas;
}
