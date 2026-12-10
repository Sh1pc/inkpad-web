/** Maps document coordinates to CSS pixels: screen = doc * scale + offset. Port of Viewport.kt. */
export interface Viewport {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 8;
const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

export const toDoc = (v: Viewport, x: number, y: number): [number, number] => [(x - v.offsetX) / v.scale, (y - v.offsetY) / v.scale];

export const pan = (v: Viewport, dx: number, dy: number): Viewport => ({ ...v, offsetX: v.offsetX + dx, offsetY: v.offsetY + dy });

export function zoomAround(v: Viewport, fx: number, fy: number, factor: number): Viewport {
  const scale = clampScale(v.scale * factor);
  const [px, py] = toDoc(v, fx, fy);
  return { scale, offsetX: fx - px * scale, offsetY: fy - py * scale };
}

export function fitWidth(viewWidth: number, pageWidth: number, margin: number, top = margin): Viewport {
  const scale = clampScale((viewWidth - 2 * margin) / pageWidth);
  return { scale, offsetX: (viewWidth - pageWidth * scale) / 2, offsetY: top };
}

/** Keeps at least part of a paged document on screen. */
export function clampToContent(v: Viewport, viewW: number, viewH: number, docW: number, docH: number): Viewport {
  const keep = 120;
  const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
  return {
    scale: v.scale,
    offsetX: clamp(v.offsetX, keep - docW * v.scale, viewW - keep),
    offsetY: clamp(v.offsetY, keep - docH * v.scale, viewH - keep),
  };
}
