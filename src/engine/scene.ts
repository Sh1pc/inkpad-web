/** The "finished strokes" layer: paper + committed ink, drawn through the tile cache. */
import { inflate, strokeBounds } from '../ink/geometry';
import type { BackgroundRef, Page } from '../model/types';
import { backgroundKey, type PageImages } from '../pdf/pageImages';
import { layoutPages, type PageLayout } from './layout';
import { drawPaper, paperColor } from './paper';
import { StrokeIndex } from './strokeIndex';
import { paintStroke } from './strokePainter';
import { TILE, TileCache } from './tileCache';
import type { Viewport } from './viewport';

export class Scene {
  pages: readonly Page[] = [];
  layout: PageLayout = layoutPages([]);
  private indexes: StrokeIndex[] = [];
  private dark = false;
  private minStep = 0;
  /** pictures for PDF / image pages */
  backgrounds: PageImages | null = null;
  private readonly tiles = new TileCache((ctx, l, t, size) => this.paintRegion(ctx, l, t, size));

  setDark(dark: boolean): void {
    if (dark === this.dark) return;
    this.dark = dark;
    this.tiles.clear();
  }

  /** Repaints the pages that show this picture. */
  backgroundLoaded(ref: BackgroundRef): void {
    const key = backgroundKey(ref);
    this.pages.forEach((p, i) => {
      if (!p.background || backgroundKey(p.background) !== key) return;
      const top = this.layout.tops[i]!;
      this.tiles.invalidate(0, top, p.width, top + p.height);
    });
  }

  /** Drops all tiles: iPadOS may empty canvases while the app is in the background. */
  repaint(): void {
    this.tiles.clear();
  }

  /** Shows new page contents, repainting only what changed. */
  setPages(pages: readonly Page[]): void {
    const old = this.pages;
    this.pages = pages;
    const samePages = old.length === pages.length && pages.every((p, i) => p.id === old[i]!.id);
    if (!samePages) {
      this.layout = layoutPages(pages);
      this.indexes = pages.map((p) => new StrokeIndex(p.strokes));
      this.tiles.clear();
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
      for (const s of b.slice(a.length)) {
        this.indexes[i]!.append(s);
        const r = strokeBounds(s);
        this.tiles.update(r.left, r.top + top, r.right, r.bottom + top, (ctx) => {
          ctx.translate(0, top);
          this.clipToPage(ctx, after);
          paintStroke(ctx, s, this.dark && !after.background);
        });
      }
      return;
    }
    this.indexes[i] = new StrokeIndex(b);
    const was = new Set(a);
    const now = new Set(b);
    for (const s of [...a.filter((x) => !now.has(x)), ...b.filter((x) => !was.has(x))]) {
      const r = inflate(strokeBounds(s), 2);
      this.tiles.invalidate(r.left, r.top + top, r.right, r.bottom + top);
    }
  }

  /** Draws the visible part of the document onto `ctx` (device pixels). */
  render(ctx: CanvasRenderingContext2D, v: Viewport, dpr: number): void {
    const { width, height } = ctx.canvas;
    const scale = v.scale * dpr;
    // Coarser rulings when zoomed far out.
    this.minStep = 9 / v.scale;
    this.tiles.setScale(scale);
    const ox = Math.round(v.offsetX * dpr);
    const oy = Math.round(v.offsetY * dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    this.keepVisible((-oy - TILE) / scale, (height - oy + TILE) / scale);
    for (let ty = Math.floor(-oy / TILE); ty * TILE + oy < height; ty++)
      for (let tx = Math.floor(-ox / TILE); tx * TILE + ox < width; tx++)
        ctx.drawImage(this.tiles.get(tx, ty), tx * TILE + ox, ty * TILE + oy);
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

  private paintRegion(ctx: CanvasRenderingContext2D, left: number, top: number, size: number): void {
    const infinite = this.layout.infinite;
    this.pages.forEach((page, i) => {
      const pageTop = this.layout.tops[i]!;
      const region = infinite
        ? { left, top, right: left + size, bottom: top + size }
        : {
            left: Math.max(0, left),
            top: Math.max(0, top - pageTop),
            right: Math.min(page.width, left + size),
            bottom: Math.min(page.height, top - pageTop + size),
          };
      if (region.left >= region.right || region.top >= region.bottom) return;
      ctx.save();
      ctx.translate(0, pageTop);
      this.clipToPage(ctx, page);
      const dark = this.dark && !page.background;
      ctx.fillStyle = paperColor(dark);
      ctx.fillRect(region.left, region.top, region.right - region.left, region.bottom - region.top);
      if (page.background) this.drawBackground(ctx, page, page.background);
      else drawPaper(ctx, page.template, region, dark, !infinite, this.minStep);
      for (const s of this.indexes[i]!.query(region)) paintStroke(ctx, s, dark);
      ctx.restore();
    });
  }
}
