/** Turns strokes into filled outline paths, caching a Path2D per stroke instance. Port of StrokePainter.kt. */
import { alphaOf } from '../model/color';
import type { Stroke, ToolType } from '../model/types';
import { outline } from '../ink/geometry';

export interface InkAppearance {
  /** opaque CSS colour */
  readonly color: string;
  readonly alpha: number;
  readonly multiply: boolean;
}

/** On dark paper near-black ink is shown light and highlights are lightened; stored colours never change. */
export function inkAppearance(tool: ToolType, argbColor: number, dark: boolean): InkAppearance {
  let r = (argbColor >>> 16) & 255;
  let g = (argbColor >>> 8) & 255;
  let b = argbColor & 255;
  let alpha = alphaOf(argbColor);
  if (dark && 0.299 * r + 0.587 * g + 0.114 * b < 60) [r, g, b] = [0xf2, 0xf2, 0xf7];
  if (tool === 'PENCIL') alpha *= 0.62;
  if (tool === 'HIGHLIGHTER' && dark) {
    const lighten = (v: number) => Math.round(v + (255 - v) * 0.25);
    [r, g, b] = [lighten(r), lighten(g), lighten(b)];
    alpha = 0x99 / 255;
  }
  return { color: `rgb(${r},${g},${b})`, alpha, multiply: tool === 'HIGHLIGHTER' && !dark };
}

const paths = new WeakMap<Stroke, Path2D>();

function pathFor(stroke: Stroke): Path2D {
  let path = paths.get(stroke);
  if (path) return path;
  path = new Path2D();
  const pts = outline(stroke);
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i]!;
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
  paths.set(stroke, path);
  return path;
}

export function paintStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, dark: boolean): void {
  const a = inkAppearance(stroke.tool, stroke.color, dark);
  ctx.globalAlpha = a.alpha;
  ctx.globalCompositeOperation = a.multiply ? 'multiply' : 'source-over';
  ctx.fillStyle = a.color;
  ctx.fill(pathFor(stroke), 'nonzero');
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}
