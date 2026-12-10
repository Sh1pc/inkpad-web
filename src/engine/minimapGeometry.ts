/** Maps the infinite canvas (ink + visible area) into a small overview box. Port of Minimap.kt. */
import { union, type Rect } from '../ink/geometry';

export interface MinimapLayout {
  /** ink bounds in box coordinates */
  readonly content: Rect;
  /** visible area in box coordinates */
  readonly view: Rect;
  readonly scale: number;
  readonly world: Rect;
  readonly ox: number;
  readonly oy: number;
}

export function minimapLayout(content: Rect, view: Rect, boxW: number, boxH: number): MinimapLayout {
  const world = union(content, view);
  const w = Math.max(1, world.right - world.left);
  const h = Math.max(1, world.bottom - world.top);
  const scale = Math.min(boxW / w, boxH / h);
  const ox = (boxW - w * scale) / 2;
  const oy = (boxH - h * scale) / 2;
  const map = (r: Rect): Rect => ({
    left: ox + (r.left - world.left) * scale,
    top: oy + (r.top - world.top) * scale,
    right: ox + (r.right - world.left) * scale,
    bottom: oy + (r.bottom - world.top) * scale,
  });
  return { content: map(content), view: map(view), scale, world, ox, oy };
}

export const minimapToWorld = (m: MinimapLayout, x: number, y: number): [number, number] => [
  m.world.left + (x - m.ox) / m.scale,
  m.world.top + (y - m.oy) / m.scale,
];
