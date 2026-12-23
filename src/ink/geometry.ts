/** Stroke shape. Ported 1:1 from Android ink/StrokeGeometry.kt — notes must look the same on both. */
import type { InkPoint, Stroke, ToolType } from '../model/types';

const HALF_PI = Math.PI / 2;
const CAP_SEGMENTS = 6;

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export const EMPTY_RECT: Rect = { left: 0, top: 0, right: 0, bottom: 0 };
export const intersects = (a: Rect, b: Rect): boolean =>
  a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
export const inflate = (r: Rect, d: number): Rect => ({ left: r.left - d, top: r.top - d, right: r.right + d, bottom: r.bottom + d });
export const union = (a: Rect, b: Rect): Rect => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});
export const contains = (r: Rect, x: number, y: number): boolean => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Rendered width of `tool` at point `p` for a base width `base`. */
export function widthAt(tool: ToolType, base: number, p: InkPoint): number {
  const pressure = clamp(p.pressure, 0, 1);
  switch (tool) {
    case 'PEN':
      return base * (0.2 + 1.1 * pressure);
    case 'BALLPOINT':
      return base * (0.95 + 0.1 * pressure);
    case 'HIGHLIGHTER':
      return base * 4;
    case 'PENCIL':
      return base * (0.5 + 0.8 * pressure) * (1 + (1.5 * clamp(p.tilt, 0, HALF_PI)) / HALF_PI);
  }
}

export const halfWidth = (tool: ToolType, base: number, p: InkPoint): number => Math.max(widthAt(tool, base, p) / 2, 0.5);

const boundsCache = new WeakMap<Stroke, Rect>();

/** Bounding box including half the stroke width (cached per stroke instance). */
export function strokeBounds(s: Stroke): Rect {
  let r = boundsCache.get(s);
  if (r) return r;
  if (s.points.length === 0) r = EMPTY_RECT;
  else {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, max = 0;
    for (const p of s.points) {
      left = Math.min(left, p.x);
      top = Math.min(top, p.y);
      right = Math.max(right, p.x);
      bottom = Math.max(bottom, p.y);
      max = Math.max(max, widthAt(s.tool, s.baseWidth, p));
    }
    r = inflate({ left, top, right, bottom }, max / 2);
  }
  boundsCache.set(s, r);
  return r;
}

export type Vec = readonly [number, number];

/** Closed polygon outlining a variable-width stroke with round caps. */
export function outline(stroke: Stroke): Vec[] {
  const pts = stroke.points;
  const first = pts[0];
  if (!first) return [];
  const half = pts.map((p) => halfWidth(stroke.tool, stroke.baseWidth, p));
  if (pts.every((p) => p.x === first.x && p.y === first.y)) {
    return circlePolygon(first.x, first.y, half.reduce((a, b) => Math.max(a, b)), CAP_SEGMENTS * 2);
  }
  const last = pts.length - 1;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= last; i++) {
    const a = pts[Math.max(i - 1, 0)]!;
    const b = pts[Math.min(i + 1, last)]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    const nx = len === 0 ? 0 : (-dy / len) * half[i]!;
    const ny = len === 0 ? half[i]! : (dx / len) * half[i]!;
    const p = pts[i]!;
    left.push([p.x + nx, p.y + ny]);
    right.push([p.x - nx, p.y - ny]);
  }
  const endAng = Math.atan2(pts[last]!.y - pts[last - 1]!.y, pts[last]!.x - pts[last - 1]!.x);
  const startAng = Math.atan2(pts[1]!.y - first.y, pts[1]!.x - first.x);
  return [...left, ...cap(pts[last]!, half[last]!, endAng), ...right.reverse(), ...cap(first, half[0]!, startAng + Math.PI)];
}

function cap(p: InkPoint, r: number, dir: number): Vec[] {
  return Array.from({ length: CAP_SEGMENTS - 1 }, (_, i) => {
    const a = dir + HALF_PI - (Math.PI * (i + 1)) / CAP_SEGMENTS;
    return [p.x + Math.cos(a) * r, p.y + Math.sin(a) * r] as const;
  });
}

function circlePolygon(cx: number, cy: number, r: number, n: number): Vec[] {
  return Array.from({ length: n }, (_, k) => {
    const a = (2 * Math.PI * k) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  });
}

export function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Shortest distance from (x, y) to the stroke's centre line. */
export function distanceToStroke(s: Stroke, x: number, y: number): number {
  const pts = s.points;
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(x - pts[0]!.x, y - pts[0]!.y);
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    best = Math.min(best, segmentDistance(x, y, pts[i]!.x, pts[i]!.y, pts[i + 1]!.x, pts[i + 1]!.y));
  }
  return best;
}
