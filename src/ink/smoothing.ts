import type { InkPoint } from '../model/types';

export const SMOOTH_ALPHA = 0.35;

/** Exponential smoothing of x/y; endpoints and per-point pressure/tilt/time are preserved. Port of Smoothing.kt. */
export function smooth(points: readonly InkPoint[], alpha = SMOOTH_ALPHA): InkPoint[] {
  if (points.length <= 2) return [...points];
  const first = points[0]!;
  const out: InkPoint[] = [first];
  let sx = first.x;
  let sy = first.y;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    sx += alpha * (p.x - sx);
    sy += alpha * (p.y - sy);
    out.push({ ...p, x: sx, y: sy });
  }
  out.push(points[points.length - 1]!);
  return out;
}
