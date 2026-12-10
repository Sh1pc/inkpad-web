/** Geometric shape from a hand-drawn stroke. Port of ShapeRecognizer.kt. */
import type { InkPoint, Stroke } from '../model/types';
import { segmentDistance, type Vec } from './geometry';

export type Shape =
  | { readonly type: 'line' | 'arrow'; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }
  | { readonly type: 'circle'; readonly cx: number; readonly cy: number; readonly r: number }
  | { readonly type: 'ellipse'; readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number }
  | { readonly type: 'polygon'; readonly points: readonly Vec[] };

const MIN_LENGTH = 20;
const LINE_TOLERANCE = 0.06;
const CLOSED_TOLERANCE = 0.2;
const ROUND_TOLERANCE = 0.12;
const RDP_FACTOR = 0.04;
const ROUND_SEGMENTS = 72;

const dist = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pathLength = (xy: readonly Vec[]): number => xy.reduce((sum, p, i) => (i ? sum + dist(xy[i - 1]!, p) : 0), 0);

function extent(xy: readonly Vec[]) {
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  const left = xs.reduce((a, b) => Math.min(a, b));
  const right = xs.reduce((a, b) => Math.max(a, b));
  const top = ys.reduce((a, b) => Math.min(a, b));
  const bottom = ys.reduce((a, b) => Math.max(a, b));
  return { left, top, right, bottom };
}

/** The shape the points most likely depict, or null for free-hand ink. */
export function recognize(points: readonly InkPoint[]): Shape | null {
  const xy: Vec[] = points.map((p) => [p.x, p.y]);
  const length = xy.length < 2 ? 0 : pathLength(xy);
  if (length < MIN_LENGTH) return null;
  const line = asLine(xy);
  if (line) return line;
  const box = extent(xy);
  const diag = Math.hypot(box.right - box.left, box.bottom - box.top);
  const simplified = rdp(xy, diag * RDP_FACTOR);
  if (dist(xy[0]!, xy[xy.length - 1]!) < length * CLOSED_TOLERANCE) return asPolygon(simplified, diag) ?? asRound(xy);
  return asArrow(simplified, length);
}

function asLine(xy: readonly Vec[]): Shape | null {
  const a = xy[0]!;
  const b = xy[xy.length - 1]!;
  const chord = dist(a, b);
  if (chord < MIN_LENGTH) return null;
  const straight = xy.every((p) => segmentDistance(p[0], p[1], a[0], a[1], b[0], b[1]) < chord * LINE_TOLERANCE);
  return straight ? { type: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1] } : null;
}

function asPolygon(simplified: readonly Vec[], diag: number): Shape | null {
  const closed = simplified.length > 2 && dist(simplified[0]!, simplified[simplified.length - 1]!) < diag * 0.15;
  const points = closed ? simplified.slice(0, -1) : simplified;
  return points.length === 3 || points.length === 4 ? { type: 'polygon', points } : null;
}

function asRound(xy: readonly Vec[]): Shape | null {
  const box = extent(xy);
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  const rx = (box.right - box.left) / 2;
  const ry = (box.bottom - box.top) / 2;
  if (rx <= 0 || ry <= 0) return null;
  if (relativeStd(xy.map(([x, y]) => Math.hypot((x - cx) / rx, (y - cy) / ry))) > ROUND_TOLERANCE) return null;
  const aspect = rx / ry;
  if (aspect < 0.8 || aspect > 1.25) return { type: 'ellipse', cx, cy, rx, ry };
  const r = xy.reduce((sum, [x, y]) => sum + Math.hypot(x - cx, y - cy), 0) / xy.length;
  return { type: 'circle', cx, cy, r };
}

function asArrow(simplified: readonly Vec[], length: number): Shape | null {
  const [tail, tip, ...head] = simplified;
  if (!tail || !tip || head.length < 2) return null;
  const shaft = dist(tail, tip);
  if (shaft < length * 0.6 || !head.every((p) => dist(p, tip) < shaft * 0.3)) return null;
  return { type: 'arrow', x1: tail[0], y1: tail[1], x2: tip[0], y2: tip[1] };
}

function relativeStd(values: readonly number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (mean === 0) return Infinity;
  return Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length) / mean;
}

/** Ramer–Douglas–Peucker polyline simplification. */
export function rdp(points: readonly Vec[], epsilon: number): Vec[] {
  if (points.length < 3) return [...points];
  const a = points[0]!;
  const b = points[points.length - 1]!;
  let max = -1;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = segmentDistance(points[i]![0], points[i]![1], a[0], a[1], b[0], b[1]);
    if (d > max) {
      max = d;
      at = i;
    }
  }
  if (max <= epsilon) return [a, b];
  return [...rdp(points.slice(0, at + 1), epsilon).slice(0, -1), ...rdp(points.slice(at), epsilon)];
}

function densify(path: readonly Vec[], step = 4): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i]!;
    const [bx, by] = path[i + 1]!;
    const n = Math.max(1, Math.floor(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  out.push(path[path.length - 1]!);
  return out;
}

function oval(cx: number, cy: number, rx: number, ry: number): Vec[] {
  return Array.from({ length: ROUND_SEGMENTS + 1 }, (_, k) => {
    const a = (2 * Math.PI * k) / ROUND_SEGMENTS;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as const;
  });
}

function shapePath(s: Shape): Vec[] {
  switch (s.type) {
    case 'line':
      return densify([[s.x1, s.y1], [s.x2, s.y2]]);
    case 'circle':
      return oval(s.cx, s.cy, s.r, s.r);
    case 'ellipse':
      return oval(s.cx, s.cy, s.rx, s.ry);
    case 'polygon':
      return densify([...s.points, s.points[0]!]);
    case 'arrow': {
      const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
      const head = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * 0.15;
      const barb = (spread: number): Vec => [s.x2 - head * Math.cos(angle + spread), s.y2 - head * Math.sin(angle + spread)];
      const tip: Vec = [s.x2, s.y2];
      return densify([[s.x1, s.y1], tip, barb(-Math.PI / 6), tip, barb(Math.PI / 6)]);
    }
  }
}

/** A clean stroke with the template's id and style. */
export function shapeToStroke(shape: Shape, template: Stroke): Stroke {
  const n = template.points.length;
  const pressure = n ? template.points.reduce((s, p) => s + p.pressure, 0) / n : 0.5;
  const t0 = template.points[0]?.t ?? 0;
  return { ...template, points: shapePath(shape).map(([x, y], i) => ({ x, y, pressure, tilt: 0, orientation: 0, t: t0 + i })) };
}
