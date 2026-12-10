/** Stroke eraser and partial eraser. Port of Eraser.kt. */
import { applyCommand, type EditCommand } from '../history/commands';
import { contains, distanceToStroke, inflate, strokeBounds, widthAt } from '../ink/geometry';
import { nextStrokeId } from '../model/ids';
import type { InkPoint, Page, Stroke } from '../model/types';
import type { ToolDefinition, ToolEnv, ToolSession } from './types';

function isHit(s: Stroke, x: number, y: number, radius: number): boolean {
  if (!contains(inflate(strokeBounds(s), radius), x, y)) return false;
  const half = s.points.reduce((m, p) => Math.max(m, widthAt(s.tool, s.baseWidth, p) / 2), 0);
  return distanceToStroke(s, x, y) <= radius + half;
}

export function eraseWhole(page: Page, x: number, y: number, radius: number): EditCommand | null {
  const hit = page.strokes.filter((s) => isHit(s, x, y, radius));
  return hit.length ? { type: 'remove', strokes: hit } : null;
}

export function erasePartial(page: Page, x: number, y: number, radius: number, newId = nextStrokeId): EditCommand | null {
  const hit = page.strokes.filter((s) => isHit(s, x, y, radius));
  // Strokes whose points are all outside the circle stay untouched.
  const cut = hit.filter((s) => s.points.some((p) => Math.hypot(p.x - x, p.y - y) <= radius));
  if (!cut.length) return null;
  const pieces = cut.flatMap((s) => {
    const runs: InkPoint[][] = [];
    let run: InkPoint[] | null = null;
    for (const p of s.points) {
      if (Math.hypot(p.x - x, p.y - y) > radius) {
        if (!run) runs.push((run = []));
        run.push(p);
      } else run = null;
    }
    return runs.map((points) => ({ ...s, id: newId(), points }));
  });
  return { type: 'replace', removed: cut, added: pieces };
}

/** One command for a whole eraser drag. */
export function diffCommand(before: Page, after: Page): EditCommand | null {
  const kept = new Set(after.strokes);
  const had = new Set(before.strokes);
  const removed = before.strokes.filter((s) => !kept.has(s));
  const added = after.strokes.filter((s) => !had.has(s));
  if (!removed.length && !added.length) return null;
  return added.length ? { type: 'replace', removed, added } : { type: 'remove', strokes: removed };
}

function beginErase(erase: typeof eraseWhole, env: ToolEnv, first: InkPoint): ToolSession {
  const radius = env.style.width;
  let working = env.page;
  const step = (points: readonly InkPoint[]) => {
    const before = working;
    for (const p of points) {
      const cmd = erase(working, p.x, p.y, radius);
      if (cmd) working = applyCommand(working, cmd);
    }
    if (working !== before) env.preview(working);
    const at = points[points.length - 1];
    if (!at) return;
    env.overlay((ctx) => {
      ctx.strokeStyle = env.dark ? '#ebebf5' : '#3c3c43';
      ctx.lineWidth = 1.5 / env.scale;
      ctx.beginPath();
      ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    });
  };
  const finish = () => {
    env.overlay(null);
    env.preview(null);
  };
  step([first]);
  return {
    move: (points) => step(points),
    end() {
      const cmd = diffCommand(env.page, working);
      if (cmd) env.commit(cmd);
      finish();
    },
    cancel: finish,
  };
}

const base = { kind: 'eraser', defaultStyle: { color: 0, width: 12 }, widthRange: [4, 60], hasColor: false } as const;

export const strokeEraser: ToolDefinition = {
  ...base,
  id: 'ERASER_STROKE',
  title: 'Ластик (штрих)',
  icon: 'M7 20h13M5.5 15.5l9-9a2 2 0 0 1 2.8 0l1.7 1.7a2 2 0 0 1 0 2.8L11 19H8z',
  begin: (env, first) => beginErase(eraseWhole, env, first),
};

export const partialEraser: ToolDefinition = {
  ...base,
  id: 'ERASER_PARTIAL',
  title: 'Ластик (часть)',
  icon: 'M7 20h13M5.5 15.5l9-9a2 2 0 0 1 2.8 0l1.7 1.7a2 2 0 0 1 0 2.8L11 19H8zM9 12l5 5',
  begin: (env, first) => beginErase(erasePartial, env, first),
};
