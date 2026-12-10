/** "Scribble to erase": a back-and-forth zigzag over ink removes that ink. Port of ScratchOut.kt. */
import type { EditCommand } from '../history/commands';
import { contains, inflate, intersects, strokeBounds } from '../ink/geometry';
import type { InkPoint, Page, Stroke } from '../model/types';

const MIN_POINTS = 12;
const MIN_EXTENT = 25;
const MIN_REVERSALS = 3;
const MIN_LENGTH_RATIO = 2.5;
const ZONE_PAD = 6;

/** Null when the stroke is ordinary writing or covers nothing. */
export function detectScratchOut(stroke: Stroke, page: Page): EditCommand | null {
  const pts = stroke.points;
  if (pts.length < MIN_POINTS) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, length = 0;
  pts.forEach((p, i) => {
    left = Math.min(left, p.x);
    top = Math.min(top, p.y);
    right = Math.max(right, p.x);
    bottom = Math.max(bottom, p.y);
    if (i) length += Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y);
  });
  const horizontal = right - left >= bottom - top;
  const major = horizontal ? right - left : bottom - top;
  if (major < MIN_EXTENT || length < major * MIN_LENGTH_RATIO) return null;
  if (reversals(pts, horizontal) < MIN_REVERSALS) return null;
  const zone = inflate({ left, top, right, bottom }, ZONE_PAD);
  const targets = page.strokes.filter(
    (s) =>
      s.id !== stroke.id &&
      s.points.length > 0 &&
      intersects(strokeBounds(s), zone) &&
      s.points.filter((p) => contains(zone, p.x, p.y)).length * 2 >= s.points.length,
  );
  return targets.length ? { type: 'remove', strokes: targets } : null;
}

function reversals(pts: readonly InkPoint[], horizontal: boolean): number {
  let count = 0;
  let dir = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = horizontal ? pts[i]!.x - pts[i - 1]!.x : pts[i]!.y - pts[i - 1]!.y;
    if (Math.abs(d) < 1) continue;
    const s = Math.sign(d);
    if (dir !== 0 && s !== dir) count++;
    dir = s;
  }
  return count;
}
