/** Finished ink and paper rendered once into 512×512 device-pixel tiles for the current zoom. */
import { intersects, union, type Rect } from '../ink/geometry';

export const TILE = 512;
export const TILE_LIMIT = 96;

interface Tile {
  readonly tx: number;
  readonly ty: number;
  readonly canvas: HTMLCanvasElement;
  dirty: Rect | null;
}

const keyOf = (tx: number, ty: number): string => `${tx},${ty}`;

export class TileCache {
  private tiles = new Map<string, Tile>();
  /** device pixels per document unit */
  private scale = 0;

  constructor(private readonly paint: (ctx: CanvasRenderingContext2D, region: Rect) => void) {}

  setScale(scale: number): void {
    if (scale === this.scale) return;
    this.clear();
    this.scale = scale;
  }

  ready(tx: number, ty: number): boolean {
    return this.tiles.get(keyOf(tx, ty))?.dirty === null;
  }

  get(tx: number, ty: number): HTMLCanvasElement {
    const key = keyOf(tx, ty);
    let tile = this.tiles.get(key);
    if (tile) this.tiles.delete(key);
    else {
      const canvas = this.tiles.size >= TILE_LIMIT ? this.evictOldest() : document.createElement('canvas');
      canvas.width = TILE;
      canvas.height = TILE;
      tile = { tx, ty, canvas, dirty: this.area(tx, ty) };
    }
    this.tiles.set(key, tile);
    if (tile.dirty) this.repaint(tile, tile.dirty);
    return tile.canvas;
  }

  /** Runs `draw` (in document coordinates) on every cached tile touching the rectangle. */
  update(r: Rect, draw: (ctx: CanvasRenderingContext2D) => void): void {
    for (const t of this.touching(r)) this.draw(t, draw);
  }

  invalidate(r: Rect): void {
    for (const t of this.touching(r)) t.dirty = t.dirty ? union(t.dirty, r) : r;
  }

  clear(): void {
    this.tiles.forEach((t) => release(t.canvas));
    this.tiles.clear();
  }

  private area(tx: number, ty: number): Rect {
    const size = TILE / this.scale;
    return { left: tx * size, top: ty * size, right: (tx + 1) * size, bottom: (ty + 1) * size };
  }

  private touching(r: Rect): Tile[] {
    return [...this.tiles.values()].filter((t) => intersects(this.area(t.tx, t.ty), r));
  }

  private repaint(t: Tile, r: Rect): void {
    const clamp = (v: number) => Math.min(TILE, Math.max(0, v));
    const x0 = clamp(Math.floor(r.left * this.scale - t.tx * TILE) - 1);
    const y0 = clamp(Math.floor(r.top * this.scale - t.ty * TILE) - 1);
    const x1 = clamp(Math.ceil(r.right * this.scale - t.tx * TILE) + 1);
    const y1 = clamp(Math.ceil(r.bottom * this.scale - t.ty * TILE) + 1);
    t.dirty = null;
    const ctx = t.canvas.getContext('2d');
    if (!ctx || x0 >= x1 || y0 >= y1) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    this.draw(t, (c) =>
      this.paint(c, {
        left: (t.tx * TILE + x0) / this.scale,
        top: (t.ty * TILE + y0) / this.scale,
        right: (t.tx * TILE + x1) / this.scale,
        bottom: (t.ty * TILE + y1) / this.scale,
      }),
    );
    ctx.restore();
  }

  private draw(t: Tile, draw: (ctx: CanvasRenderingContext2D) => void): void {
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
