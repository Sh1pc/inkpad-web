/** The "finished strokes" layer: paper + committed ink, drawn through the tile cache. */
import { inflate, strokeBounds, type Rect } from '../ink/geometry';
import type { BackgroundRef, Page } from '../model/types';
import { backgroundKey, type PageImages } from '../pdf/pageImages';
import { layoutPages, type PageLayout } from './layout';
import { drawPaper, paperColor } from './paper';
import { StrokeIndex } from './strokeIndex';
import { paintStroke } from './strokePainter';
import { TILE, TILE_LIMIT, TileCache } from './tileCache';
import type { Viewport } from './viewport';

const PAPER_BLEED = 8;

interface TileRange {
  readonly ox: number;
  readonly oy: number;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

export class Scene {
  pages: readonly Page[] = [];
  layout: PageLayout = layoutPages([]);
  private indexes: (StrokeIndex | null)[] = [];
  private changed = true;
  private dark = false;
  private minStep = 0;
  /** pictures for PDF / image pages */
  backgrounds: PageImages | null = null;
  private readonly tiles = new TileCache((ctx, region) => this.paintRegion(ctx, region));

  setDark(dark: boolean): void {
    if (dark === this.dark) return;
    this.dark = dark;
    this.repaint();
  }

  /** Repaints the pages that show this picture. */
  backgroundLoaded(ref: BackgroundRef): void {
    const key = backgroundKey(ref);
    this.pages.forEach((p, i) => {
      if (!p.background || backgroundKey(p.background) !== key) return;
      const top = this.layout.tops[i]!;
      this.invalidate({ left: 0, top, right: p.width, bottom: top + p.height });
    });
  }

  /** Drops all tiles: iPadOS may empty canvases while the app is in the background. */
  repaint(): void {
    this.tiles.clear();
    this.changed = true;
  }

  touch(): void {
    this.changed = true;
  }

  get stale(): boolean {
    return this.changed;
  }

  private invalidate(r: Rect): void {
    this.tiles.invalidate(r);
    this.changed = true;
  }

  private index(i: number): StrokeIndex {
    return (this.indexes[i] ??= new StrokeIndex(this.pages[i]!.strokes));
  }

  /** Shows new page contents, repainting only what changed. */
  setPages(pages: readonly Page[]): void {
    const old = this.pages;
    this.pages = pages;
    const samePages = old.length === pages.length && pages.every((p, i) => p.id === old[i]!.id);
    if (!samePages) {
      const known = new Map(old.map((p, i) => [p.strokes, this.indexes[i] ?? null]));
      const before = this.layout;
      this.layout = layoutPages(pages);
      this.indexes = pages.map((p) => known.get(p.strokes) ?? null);
      const same = pages.findIndex((p, i) => p !== old[i] || this.layout.tops[i] !== before.tops[i]);
      const from = same < 0 ? pages.length : same;
      const top = this.layout.tops[from] ?? this.layout.height;
      this.invalidate({ left: -Infinity, top, right: Infinity, bottom: Infinity });
      return;
    }
    pages.forEach((page, i) => this.diff(i, old[i]!, page));
  }

  private diff(i: number, before: Page, after: Page): void {
    if (before === after) return;
    const top = this.layout.tops[i]!;
    const a = before.strokes;
    const b = after.strokes;
    if (b.length >= a.length && a.every((s, n) => s === b[n])) {
      if (b.length > a.length) this.changed = true;
      for (const s of b.slice(a.length)) {
        this.indexes[i]?.append(s);
        const r = strokeBounds(s);
        this.tiles.update({ left: r.left, top: r.top + top, right: r.right, bottom: r.bottom + top }, (ctx) => {
          ctx.translate(0, top);
          this.clipToPage(ctx, after);
          paintStroke(ctx, s, this.dark && !after.background);
        });
      }
      return;
    }
    this.indexes[i] = null;
    const was = new Set(a);
    const now = new Set(b);
    for (const s of [...a.filter((x) => !now.has(x)), ...b.filter((x) => !was.has(x))]) {
      const r = inflate(strokeBounds(s), 2);
      this.invalidate({ left: r.left, top: r.top + top, right: r.right, bottom: r.bottom + top });
    }
  }

  /** Draws the visible part of the document onto `ctx` (device pixels). */
  render(ctx: CanvasRenderingContext2D, v: Viewport, dpr: number, budgetMs = Infinity): boolean {
    const { width, height } = ctx.canvas;
    const deadline = performance.now() + budgetMs;
    const range = this.prepareRange(v, dpr, width, height);
    const { ox, oy } = range;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    let complete = true;
    let painted = false;
    for (let ty = range.y0; ty <= range.y1; ty++)
      for (let tx = range.x0; tx <= range.x1; tx++) {
        if (!this.tiles.ready(tx, ty)) {
          if (painted && performance.now() > deadline) {
            this.placeholder(ctx, tx * TILE + ox, ty * TILE + oy, tx, ty, v.scale * dpr);
            complete = false;
            continue;
          }
          painted = true;
        }
        ctx.drawImage(this.tiles.get(tx, ty), tx * TILE + ox, ty * TILE + oy);
      }
    this.changed = !complete;
    if (complete && Number.isFinite(budgetMs)) this.paintAround(range, deadline);
    return complete;
  }

  prepare(v: Viewport, dpr: number, width: number, height: number, budgetMs: number): boolean {
    const deadline = performance.now() + budgetMs;
    const { x0, x1, y0, y1 } = this.prepareRange(v, dpr, width, height);
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++) {
        if (this.tiles.ready(tx, ty)) continue;
        this.tiles.get(tx, ty);
        if (performance.now() > deadline) return false;
      }
    return true;
  }

  prefetch(v: Viewport, dpr: number, width: number, height: number, budgetMs: number): boolean {
    return this.paintAround(this.prepareRange(v, dpr, width, height), performance.now() + budgetMs);
  }

  private paintAround({ x0, x1, y0, y1 }: TileRange, deadline: number): boolean {
    if ((x1 - x0 + 3) * (y1 - y0 + 3) > TILE_LIMIT) return true;
    for (let ty = y0 - 1; ty <= y1 + 1; ty++)
      for (let tx = x0 - 1; tx <= x1 + 1; tx++) {
        if (this.tiles.ready(tx, ty)) continue;
        if (performance.now() > deadline) return false;
        this.tiles.get(tx, ty);
      }
    return true;
  }

  private prepareRange(v: Viewport, dpr: number, width: number, height: number): TileRange {
    const scale = v.scale * dpr;
    // Coarser rulings when zoomed far out.
    this.minStep = 9 / v.scale;
    this.tiles.setScale(scale);
    const ox = Math.round(v.offsetX * dpr);
    const oy = Math.round(v.offsetY * dpr);
    this.keepVisible((-oy - TILE) / scale, (height - oy + TILE) / scale);
    return {
      ox,
      oy,
      x0: Math.floor(-ox / TILE),
      x1: Math.ceil((width - ox) / TILE) - 1,
      y0: Math.floor(-oy / TILE),
      y1: Math.ceil((height - oy) / TILE) - 1,
    };
  }

  private placeholder(ctx: CanvasRenderingContext2D, x: number, y: number, tx: number, ty: number, scale: number): void {
    const size = TILE / scale;
    const left = tx * size;
    const top = ty * size;
    this.pages.forEach((page, i) => {
      const pageTop = this.layout.tops[i]!;
      const l = this.layout.infinite ? left : Math.max(0, left);
      const r = this.layout.infinite ? left + size : Math.min(page.width, left + size);
      const t = this.layout.infinite ? top : Math.max(pageTop, top);
      const b = this.layout.infinite ? top + size : Math.min(pageTop + page.height, top + size);
      if (l >= r || t >= b) return;
      ctx.fillStyle = paperColor(this.dark && !page.background);
      ctx.fillRect(x + (l - left) * scale, y + (t - top) * scale, (r - l) * scale, (b - t) * scale);
    });
  }

  dispose(): void {
    this.tiles.clear();
  }

  private keepVisible(top: number, bottom: number): void {
    this.backgrounds?.keepVisible(
      this.pages.flatMap((p, i) => {
        const pageTop = this.layout.tops[i]!;
        return p.background && pageTop < bottom && pageTop + p.height > top ? [p.background] : [];
      }),
    );
  }

  /** A PDF page is a light sheet even in the dark theme, and while it is still loading. */
  private drawBackground(ctx: CanvasRenderingContext2D, page: Page, ref: BackgroundRef): void {
    const wanted = Math.ceil((page.width * ctx.getTransform().a) / 620) * 620;
    const picture = this.backgrounds?.get(ref, Math.min(2480, wanted));
    if (picture) ctx.drawImage(picture, 0, 0, page.width, page.height);
  }

  private clipToPage(ctx: CanvasRenderingContext2D, page: Page): void {
    if (this.layout.infinite) return;
    ctx.beginPath();
    ctx.rect(0, 0, page.width, page.height);
    ctx.clip();
  }

  private paintRegion(ctx: CanvasRenderingContext2D, area: Rect): void {
    const infinite = this.layout.infinite;
    this.pages.forEach((page, i) => {
      const pageTop = this.layout.tops[i]!;
      const region = infinite
        ? area
        : {
            left: Math.max(0, area.left),
            top: Math.max(0, area.top - pageTop),
            right: Math.min(page.width, area.right),
            bottom: Math.min(page.height, area.bottom - pageTop),
          };
      if (region.left >= region.right || region.top >= region.bottom) return;
      ctx.save();
      ctx.translate(0, pageTop);
      this.clipToPage(ctx, page);
      const dark = this.dark && !page.background;
      ctx.fillStyle = paperColor(dark);
      ctx.fillRect(region.left, region.top, region.right - region.left, region.bottom - region.top);
      if (page.background) this.drawBackground(ctx, page, page.background);
      else drawPaper(ctx, page.template, inflate(region, PAPER_BLEED), dark, !infinite, this.minStep);
      for (const s of this.index(i).query(region)) paintStroke(ctx, s, dark);
      ctx.restore();
    });
  }
}
