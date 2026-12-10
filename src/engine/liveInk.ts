/**
 * The "stroke being written" layer. Only the new segment is drawn on each pen event;
 * the not-yet-final tip and the predicted points go to a separate canvas that is redrawn every time.
 * Segments are painted opaque and the transparency is applied to the whole layer, so joints don't darken.
 */
import { halfWidth } from '../ink/geometry';
import { SMOOTH_ALPHA } from '../ink/smoothing';
import type { InkPoint, ToolType } from '../model/types';
import { inkAppearance } from './strokePainter';

/** page → device pixel transform */
export interface PageTransform {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
  /** page size for clipping; 0 = infinite */
  readonly width: number;
  readonly height: number;
}

export class LiveInk {
  private tool: ToolType = 'PEN';
  private base = 1;
  private last: InkPoint | null = null;
  private pending: InkPoint | null = null;
  private sx = 0;
  private sy = 0;
  private tailBox: [number, number, number, number] | null = null;

  constructor(
    private readonly group: HTMLElement,
    private readonly body: CanvasRenderingContext2D,
    private readonly tip: CanvasRenderingContext2D,
  ) {}

  begin(tool: ToolType, color: number, baseWidth: number, dark: boolean, t: PageTransform): void {
    this.clear();
    this.tool = tool;
    this.base = baseWidth;
    const a = inkAppearance(tool, color, dark);
    this.group.style.opacity = String(a.alpha);
    this.group.style.mixBlendMode = a.multiply ? 'multiply' : 'normal';
    for (const ctx of [this.body, this.tip]) {
      ctx.save();
      ctx.setTransform(t.scale, 0, 0, t.scale, t.x, t.y);
      if (t.width > 0) {
        ctx.beginPath();
        ctx.rect(0, 0, t.width, t.height);
        ctx.clip();
      }
      ctx.fillStyle = a.color;
    }
  }

  /** Adds a raw pen point (same smoothing as the stored stroke). */
  add(p: InkPoint): void {
    if (!this.last) {
      this.last = p;
      this.sx = p.x;
      this.sy = p.y;
      this.dot(this.body, p);
      return;
    }
    const prev = this.pending;
    this.pending = p;
    if (!prev) return;
    this.sx += SMOOTH_ALPHA * (prev.x - this.sx);
    this.sy += SMOOTH_ALPHA * (prev.y - this.sy);
    const smoothed = { ...prev, x: this.sx, y: this.sy };
    this.segment(this.body, this.last, smoothed);
    this.last = smoothed;
  }

  /** Redraws the temporary tip: up to the newest raw point, then the predicted points. */
  drawTip(predicted: readonly InkPoint[]): void {
    this.clearTip();
    if (!this.last) return;
    let from = this.last;
    let box: [number, number, number, number] = [from.x, from.y, from.x, from.y];
    const pad = this.base * 5;
    for (const p of this.pending ? [this.pending, ...predicted] : predicted) {
      this.segment(this.tip, from, p);
      box = [Math.min(box[0], p.x), Math.min(box[1], p.y), Math.max(box[2], p.x), Math.max(box[3], p.y)];
      from = p;
    }
    this.tailBox = [box[0] - pad, box[1] - pad, box[2] - box[0] + 2 * pad, box[3] - box[1] + 2 * pad];
  }

  clear(): void {
    this.last = null;
    this.pending = null;
    this.tailBox = null;
    for (const ctx of [this.body, this.tip]) {
      ctx.restore();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    }
  }

  private clearTip(): void {
    if (this.tailBox) this.tip.clearRect(...this.tailBox);
    this.tailBox = null;
  }

  private dot(ctx: CanvasRenderingContext2D, p: InkPoint): void {
    ctx.beginPath();
    ctx.arc(p.x, p.y, halfWidth(this.tool, this.base, p), 0, Math.PI * 2);
    ctx.fill();
  }

  private segment(ctx: CanvasRenderingContext2D, a: InkPoint, b: InkPoint): void {
    const ra = halfWidth(this.tool, this.base, a);
    const rb = halfWidth(this.tool, this.base, b);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    ctx.beginPath();
    ctx.moveTo(a.x + nx * ra, a.y + ny * ra);
    ctx.lineTo(b.x + nx * rb, b.y + ny * rb);
    ctx.lineTo(b.x - nx * rb, b.y - ny * rb);
    ctx.lineTo(a.x - nx * ra, a.y - ny * ra);
    ctx.closePath();
    ctx.fill();
    this.dot(ctx, b);
  }
}
