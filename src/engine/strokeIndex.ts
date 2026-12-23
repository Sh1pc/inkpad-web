/** Grid spatial index of a page's strokes (tile rendering, eraser, lasso, scratch-out). */
import { intersects, strokeBounds, type Rect } from '../ink/geometry';
import type { Stroke } from '../model/types';

const CELL = 256;
/** Strokes covering more cells than this are checked on every query instead. */
const MAX_CELLS = 64;
const STRIDE = 2 ** 26;
const cellKey = (x: number, y: number): number => x * STRIDE + y;

export class StrokeIndex {
  private cells = new Map<number, number[]>();
  private large: number[] = [];
  private strokes: Stroke[] = [];

  constructor(strokes: readonly Stroke[] = []) {
    strokes.forEach((s) => this.append(s));
  }

  /** Adds a stroke on top of all others. */
  append(s: Stroke): void {
    const n = this.strokes.push(s) - 1;
    const b = strokeBounds(s);
    const x0 = Math.floor(b.left / CELL), x1 = Math.floor(b.right / CELL);
    const y0 = Math.floor(b.top / CELL), y1 = Math.floor(b.bottom / CELL);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS) {
      this.large.push(n);
      return;
    }
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const key = cellKey(x, y);
        const cell = this.cells.get(key);
        if (cell) cell.push(n);
        else this.cells.set(key, [n]);
      }
  }

  /** Strokes whose bounds touch `r`, in drawing order. */
  query(r: Rect): Stroke[] {
    const x0 = Math.floor(r.left / CELL), x1 = Math.floor(r.right / CELL);
    const y0 = Math.floor(r.top / CELL), y1 = Math.floor(r.bottom / CELL);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > this.strokes.length) {
      return this.strokes.filter((s) => intersects(strokeBounds(s), r));
    }
    const found = new Set<number>(this.large);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) this.cells.get(cellKey(x, y))?.forEach((n) => found.add(n));
    return [...found]
      .sort((a, b) => a - b)
      .map((n) => this.strokes[n]!)
      .filter((s) => intersects(strokeBounds(s), r));
  }
}
