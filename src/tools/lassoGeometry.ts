/** Lasso selection maths. Port of Lasso.kt and SelectionGeometry.kt. */
import { inflate, intersects, strokeBounds, union, type Rect, type Vec } from '../ink/geometry';
import { withRgb } from '../model/color';
import { nextStrokeId } from '../model/ids';
import type { Page, Stroke } from '../model/types';

/** Even-odd ray casting test. */
export function pointInPolygon(x: number, y: number, polygon: readonly Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Strokes with at least half of their points inside the polygon. */
export function selectByLasso(page: Page, polygon: readonly Vec[]): Stroke[] {
  if (polygon.length < 3) return [];
  const box = polygon.reduce<Rect>(
    (r, [x, y]) => union(r, { left: x, top: y, right: x, bottom: y }),
    { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
  );
  return page.strokes.filter(
    (s) =>
      s.points.length > 0 &&
      intersects(strokeBounds(s), box) &&
      s.points.filter((p) => pointInPolygon(p.x, p.y, polygon)).length * 2 >= s.points.length,
  );
}

export const selectionBounds = (strokes: readonly Stroke[]): Rect | null =>
  strokes.length ? strokes.map(strokeBounds).reduce(union) : null;

/** Scale around (px, py), then move by (dx, dy). */
export interface Transform {
  readonly dx: number;
  readonly dy: number;
  readonly scale: number;
  readonly px: number;
  readonly py: number;
}

/** Stroke widths scale too. Ids are kept. */
export const transformStrokes = (strokes: readonly Stroke[], t: Transform): Stroke[] =>
  strokes.map((s) => ({
    ...s,
    baseWidth: s.baseWidth * t.scale,
    points: s.points.map((p) => ({ ...p, x: t.px + (p.x - t.px) * t.scale + t.dx, y: t.py + (p.y - t.py) * t.scale + t.dy })),
  }));

/** New colour, each stroke keeps its own opacity. */
export const recolorStrokes = (strokes: readonly Stroke[], color: number): Stroke[] =>
  strokes.map((s) => ({ ...s, color: withRgb(s.color, color) }));

export const cloneStrokes = (strokes: readonly Stroke[], dx: number, dy: number, newId = nextStrokeId): Stroke[] =>
  transformStrokes(strokes, { dx, dy, scale: 1, px: 0, py: 0 }).map((s) => ({ ...s, id: newId() }));

export type DragMode = 'move' | 'scale';

/** Space between the ink and the selection frame, and the touch radius of the corner handle (screen px). */
export const FRAME_PAD = 10;
const HANDLE_RADIUS = 28;

/** What a pen-down at (x, y) grabs; `scale` is screen px per page unit. */
export function hitSelection(bounds: Rect, x: number, y: number, scale: number): DragMode | null {
  const frame = inflate(bounds, FRAME_PAD / scale);
  if (Math.hypot(x - frame.right, y - frame.bottom) * scale < HANDLE_RADIUS) return 'scale';
  return x >= frame.left && x <= frame.right && y >= frame.top && y <= frame.bottom ? 'move' : null;
}

export function dragTransform(mode: DragMode, bounds: Rect, from: Vec, to: Vec): Transform {
  if (mode === 'move') return { dx: to[0] - from[0], dy: to[1] - from[1], scale: 1, px: 0, py: 0 };
  const { left: px, top: py } = bounds;
  const start = Math.max(1, Math.hypot(from[0] - px, from[1] - py));
  const scale = Math.min(10, Math.max(0.1, Math.hypot(to[0] - px, to[1] - py) / start));
  return { dx: 0, dy: 0, scale, px, py };
}
