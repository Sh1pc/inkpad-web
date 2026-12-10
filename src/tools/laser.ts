/** Laser pointer: a glowing trail that fades away and is never saved. */
import { argb, cssRgb } from '../model/color';
import type { InkPoint } from '../model/types';
import type { ToolDefinition, ToolEnv } from './types';

export const LASER_FADE_MS = 1400;

export const trailAlpha = (now: number, endedAt: number): number => Math.min(1, Math.max(0, 1 - (now - endedAt) / LASER_FADE_MS));

interface Trail {
  readonly points: InkPoint[];
  /** null while the pen is still down */
  endedAt: number | null;
}

let trails: Trail[] = [];
let env: ToolEnv | null = null;
let frame = 0;

function paint(ctx: CanvasRenderingContext2D, points: readonly InkPoint[], alpha: number, color: string, unit: number): void {
  const first = points[0];
  if (!first) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [style, width, a] of [[color, 4, 0.35], [color, 1.8, 1], ['#ffffff', 0.9, 0.9]] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width * unit;
    ctx.globalAlpha = alpha * a;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function tick(): void {
  frame = 0;
  const current = env;
  if (!current) return;
  const now = performance.now();
  trails = trails.filter((t) => t.endedAt === null || trailAlpha(now, t.endedAt) > 0);
  if (!trails.length) return current.overlay(null);
  const color = cssRgb(current.style.color);
  const unit = current.style.width / current.scale;
  current.overlay((ctx) => {
    for (const t of trails) paint(ctx, t.points, t.endedAt === null ? 1 : trailAlpha(now, t.endedAt), color, unit);
  });
  frame = requestAnimationFrame(tick);
}

const redraw = () => void (frame ||= requestAnimationFrame(tick));

export const laser: ToolDefinition = {
  id: 'LASER',
  title: 'Указка',
  icon: 'M12 12h.01M12 3v4M12 17v4M3 12h4M17 12h4M5.600 5.600l2.800 2.800M15.600 15.600l2.800 2.800M5.600 18.400l2.800-2.800M15.600 8.400l2.800-2.800',
  kind: 'other',
  defaultStyle: { color: argb(255, 255, 59, 48), width: 3 },
  widthRange: [2, 8],
  hasColor: true,
  begin(next, first) {
    // trails of another page or zoom level would be drawn in the wrong place
    if (env && (env.page.id !== next.page.id || env.scale !== next.scale)) trails = [];
    env = next;
    const trail: Trail = { points: [first], endedAt: null };
    trails.push(trail);
    redraw();
    return {
      move(points) {
        trail.points.push(...points);
        redraw();
      },
      end() {
        trail.endedAt = performance.now();
        redraw();
      },
      cancel() {
        trails = trails.filter((t) => t !== trail);
        redraw();
      },
    };
  },
};
