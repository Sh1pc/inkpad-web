/** Hit tests on stroke geometry, shared by the eraser and by taps on strokes. */
import type { Stroke } from '../model/types';
import { distanceToStroke, strokeBounds, widthAt } from './geometry';

const halfWidths = new WeakMap<Stroke, number>();

function maxHalfWidth(s: Stroke): number {
  let half = halfWidths.get(s);
  if (half === undefined) {
    half = s.points.reduce((m, p) => Math.max(m, widthAt(s.tool, s.baseWidth, p) / 2), 0);
    halfWidths.set(s, half);
  }
  return half;
}

/** True when the circle (x, y, radius) touches the stroke's drawn outline. */
export function isHit(s: Stroke, x: number, y: number, radius: number): boolean {
  const b = strokeBounds(s);
  if (x < b.left - radius || x > b.right + radius || y < b.top - radius || y > b.bottom + radius) return false;
  return distanceToStroke(s, x, y) <= radius + maxHalfWidth(s);
}

/** The topmost stroke under the point, or null. Coordinates are page-local. */
export function strokeAt(strokes: readonly Stroke[], x: number, y: number, radius: number): Stroke | null {
  for (let i = strokes.length - 1; i >= 0; i--) {
    const s = strokes[i]!;
    if (isHit(s, x, y, radius)) return s;
  }
  return null;
}
