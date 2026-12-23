/** Lasso: circle strokes to select them; drag the frame to move, its corner to scale. */
import { paintStroke } from '../engine/strokePainter';
import { inflate, type Rect, type Vec } from '../ink/geometry';
import type { InkPoint, Stroke } from '../model/types';
import {
  dragTransform, FRAME_PAD, hitSelection, selectByLasso, selectionBounds, transformStrokes, type DragMode, type Transform,
} from './lassoGeometry';
import { clearSelection, select, selectionStore } from './selectionStore';
import type { ToolDefinition, ToolEnv, ToolSession } from './types';

const accent = (dark: boolean) => (dark ? '#0a84ff' : '#007aff');

function beginLoop(env: ToolEnv, first: InkPoint): ToolSession {
  clearSelection();
  const loop: Vec[] = [[first.x, first.y]];
  const draw = () =>
    env.overlay((ctx) => {
      ctx.strokeStyle = accent(env.dark);
      ctx.lineWidth = 1.5 / env.scale;
      ctx.setLineDash([6 / env.scale, 5 / env.scale]);
      ctx.beginPath();
      for (const [x, y] of loop) ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);
    });
  return {
    move(points) {
      for (const p of points) loop.push([p.x, p.y]);
      draw();
    },
    end() {
      env.overlay(null);
      select(env.page.id, selectByLasso(env.page, loop));
    },
    cancel: () => env.overlay(null),
  };
}

function beginDrag(mode: DragMode, env: ToolEnv, first: InkPoint, picked: readonly Stroke[], bounds: Rect): ToolSession {
  const from: Vec = [first.x, first.y];
  const taken = new Set(picked);
  let t: Transform | null = null;
  const finish = () => {
    env.overlay(null);
    env.preview(null);
  };
  return {
    noLongPress: true,
    move(points) {
      const at = points[points.length - 1];
      if (!at) return;
      // The rest of the page is redrawn once; the dragged strokes then live on the top layer.
      if (!t) env.preview({ ...env.page, strokes: env.page.strokes.filter((s) => !taken.has(s)) });
      const now = dragTransform(mode, bounds, from, [at.x, at.y]);
      t = now;
      env.overlay((ctx) => {
        ctx.save();
        ctx.translate(now.px + now.dx, now.py + now.dy);
        ctx.scale(now.scale, now.scale);
        ctx.translate(-now.px, -now.py);
        for (const s of picked) paintStroke(ctx, s, env.dark);
        const frame = inflate(bounds, FRAME_PAD / env.scale / now.scale);
        ctx.strokeStyle = accent(env.dark);
        ctx.lineWidth = 1.5 / env.scale / now.scale;
        ctx.strokeRect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top);
        ctx.restore();
      });
    },
    end() {
      if (t) env.commit({ type: 'replace', removed: picked, added: transformStrokes(picked, t) });
      finish();
    },
    cancel: finish,
  };
}

export const lasso: ToolDefinition = {
  id: 'LASSO',
  title: 'Лассо',
  icon: 'M12 4c5 0 9 2.500 9 6s-4 6-9 6-9-2.500-9-6 4-6 9-6zM7 15c-1 2 1 3 1 5',
  kind: 'other',
  defaultStyle: { color: 0, width: 1 },
  widthRange: [1, 1],
  hasColor: false,
  hasWidth: false,
  begin(env, first) {
    const { selection } = selectionStore.get();
    if (selection?.pageId === env.page.id) {
      const picked = env.page.strokes.filter((s) => selection.ids.has(s.id));
      const bounds = selectionBounds(picked);
      const mode = bounds && hitSelection(bounds, first.x, first.y, env.scale);
      if (bounds && mode) return beginDrag(mode, env, first, picked, bounds);
    }
    return beginLoop(env, first);
  },
};
