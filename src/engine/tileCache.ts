/** Finished ink and paper rendered once into 512×512 device-pixel tiles for the current zoom. */
export const TILE = 512;
const LIMIT = 96;

export class TileCache {
  private tiles = new Map<string, { tx: number; ty: number; canvas: HTMLCanvasElement }>();
  /** device pixels per document unit */
  private scale = 0;

  constructor(private readonly paint: (ctx: CanvasRenderingContext2D, left: number, top: number, size: number) => void) {}

  setScale(scale: number): void {
    if (scale === this.scale) return;
    this.clear();
    this.scale = scale;
  }

  get(tx: number, ty: number): HTMLCanvasElement {
    const key = `${tx},${ty}`;
    const hit = this.tiles.get(key);
    if (hit) {
      this.tiles.delete(key);
      this.tiles.set(key, hit);
      return hit.canvas;
    }
    const canvas = this.tiles.size >= LIMIT ? this.evictOldest() : document.createElement('canvas');
    canvas.width = TILE;
    canvas.height = TILE;
    const tile = { tx, ty, canvas };
    this.tiles.set(key, tile);
    this.draw(tile, (ctx) => this.paint(ctx, (tx * TILE) / this.scale, (ty * TILE) / this.scale, TILE / this.scale));
    return canvas;
  }

  /** Runs `draw` (in document coordinates) on every cached tile touching the rectangle. */
  update(left: number, top: number, right: number, bottom: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
    for (const t of this.touching(left, top, right, bottom)) this.draw(t[1], draw);
  }

  invalidate(left: number, top: number, right: number, bottom: number): void {
    for (const [key, t] of this.touching(left, top, right, bottom)) {
      release(t.canvas);
      this.tiles.delete(key);
    }
  }

  clear(): void {
    this.tiles.forEach((t) => release(t.canvas));
    this.tiles.clear();
  }

  private touching(left: number, top: number, right: number, bottom: number) {
    const size = TILE / this.scale;
    return [...this.tiles].filter(
      ([, t]) => t.tx * size <= right && (t.tx + 1) * size >= left && t.ty * size <= bottom && (t.ty + 1) * size >= top,
    );
  }

  private draw(t: { tx: number; ty: number; canvas: HTMLCanvasElement }, draw: (ctx: CanvasRenderingContext2D) => void): void {
    const ctx = t.canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(this.scale, 0, 0, this.scale, -t.tx * TILE, -t.ty * TILE);
    draw(ctx);
    ctx.restore();
  }

  private evictOldest(): HTMLCanvasElement {
    const [key, t] = this.tiles.entries().next().value!;
    this.tiles.delete(key);
    return t.canvas;
  }
}

/** Safari keeps canvas memory until the size is zeroed. */
export function release(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}
