import { smooth } from '../ink/smoothing';
import { nextStrokeId } from '../model/ids';
import type { InkPoint, Stroke, ToolType } from '../model/types';
import type { ToolDefinition, ToolEnv, ToolSession } from './types';

/** Collects raw points; the stored stroke is the smoothed version. */
export function beginInk(type: ToolType, env: ToolEnv, first: InkPoint, makeId = nextStrokeId): ToolSession {
  const raw: InkPoint[] = [first];
  const live = env.startInk(type);
  live.add(first);
  return {
    move(points, predicted) {
      for (const p of points) {
        const last = raw[raw.length - 1]!;
        if (p.x === last.x && p.y === last.y) continue;
        raw.push(p);
        live.add(p);
      }
      live.drawTip(predicted);
    },
    end() {
      const stroke: Stroke = {
        id: makeId(),
        tool: type,
        color: env.style.color,
        baseWidth: env.style.width,
        points: smooth(raw),
      };
      env.commit({ type: 'add', strokes: [stroke] });
    },
    cancel() {},
  };
}

type InkSpec = Omit<ToolDefinition, 'begin' | 'kind' | 'hasColor' | 'id'> & { readonly id: ToolType };

export const inkTool = (spec: InkSpec): ToolDefinition => ({
  ...spec,
  kind: 'ink',
  hasColor: true,
  begin: (env, first) => beginInk(spec.id, env, first),
});
