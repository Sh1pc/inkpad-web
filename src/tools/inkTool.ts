import { paintStroke } from '../engine/strokePainter';
import { recognize, shapeToStroke } from '../ink/shapeRecognizer';
import { smooth } from '../ink/smoothing';
import { nextStrokeId } from '../model/ids';
import type { InkPoint, Stroke, ToolType } from '../model/types';
import { detectScratchOut } from './scratchOut';
import type { ToolDefinition, ToolEnv, ToolSession } from './types';

/** Holding the pen still this long at the end of a stroke turns it into a clean shape. */
const HOLD_MS = 600;
/** Movement that still counts as holding still, screen px. */
const HOLD_SLOP = 6;

/** Collects raw points; the stored stroke is the smoothed version. */
export function beginInk(type: ToolType, env: ToolEnv, first: InkPoint, makeId = nextStrokeId): ToolSession {
  const raw: InkPoint[] = [first];
  const live = env.startInk(type);
  live.add(first);
  const id = makeId();
  const styled = (points: readonly InkPoint[]): Stroke => ({
    id,
    tool: type,
    color: env.style.color,
    baseWidth: env.style.width,
    points,
  });

  let snapped: Stroke | null = null;
  let anchor = first;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stopHold = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const snap = () => {
    const shape = recognize(raw);
    if (!shape) return;
    const clean = shapeToStroke(shape, styled(raw));
    snapped = clean;
    env.startInk(type); // wipes the hand-drawn line
    env.overlay((ctx) => paintStroke(ctx, clean, env.dark));
  };

  return {
    move(points, predicted) {
      if (snapped) return;
      for (const p of points) {
        const last = raw[raw.length - 1]!;
        if (p.x === last.x && p.y === last.y) continue;
        raw.push(p);
        live.add(p);
        if (Math.hypot(p.x - anchor.x, p.y - anchor.y) * env.scale > HOLD_SLOP) {
          anchor = p;
          stopHold();
          if (env.holdToShape !== false) timer = setTimeout(snap, HOLD_MS);
        }
      }
      live.drawTip(predicted);
    },
    end() {
      stopHold();
      if (snapped) {
        env.commit({ type: 'add', strokes: [snapped] });
        env.overlay(null);
        return;
      }
      const stroke = styled(smooth(raw));
      const erase = env.scratchOut && type !== 'HIGHLIGHTER' ? detectScratchOut(styled(raw), env.page) : null;
      env.commit(erase ?? { type: 'add', strokes: [stroke] });
    },
    cancel() {
      stopHold();
      if (snapped) env.overlay(null);
    },
  };
}

type InkSpec = Omit<ToolDefinition, 'begin' | 'kind' | 'hasColor' | 'id'> & { readonly id: ToolType };

export const inkTool = (spec: InkSpec): ToolDefinition => ({
  ...spec,
  kind: 'ink',
  hasColor: true,
  begin: (env, first) => beginInk(spec.id, env, first),
});
