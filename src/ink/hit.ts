/** Hit tests on stroke geometry, shared by the eraser and by taps on strokes. */
import type { Stroke } from '../model/types';
import { contains, distanceToStroke, inflate, strokeBounds, widthAt } from './geometry';

/** True when the circle (x, y, radius) touches the stroke's drawn outline. */
export function isHit(s: Stroke, x: number, y: number, radius: number): boolean {
  if (!contains(inflate(strokeBounds(s), radius), x, y)) return false;
  const half = s.points.reduce((m, p) => Math.max(m, widthAt(s.tool, s.baseWidth, p) / 2), 0);
  return distanceToStroke(s, x, y) <= radius + half;
}

/** The topmost stroke under the point, or null. Coordinates are page-local. */
export function strokeAt(strokes: readonly Stroke[], x: number, y: number, radius: number): Stroke | null {
  for (let i = strokes.length - 1; i >= 0; i--) {
    const s = strokes[i]!;
    if (isHit(s, x, y, radius)) return s;
  }
  return null;
}
