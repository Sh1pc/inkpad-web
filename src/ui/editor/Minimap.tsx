/** Overview of the infinite canvas in the bottom right corner; tap or drag to jump there. */
import { useEffect, useRef } from 'preact/hooks';
import { minimapLayout, minimapToWorld, type MinimapLayout } from '../../engine/minimapGeometry';
import { strokeBounds, union, type Rect } from '../../ink/geometry';
import { prefs } from '../../state/services';
import { useStore } from '../hooks';
import type { Page } from '../../model/types';
import type { EditorContext } from './context';
import { useViewport } from './useViewport';

const WIDTH = 134;
const HEIGHT = 66;

const bounds = new WeakMap<Page, Rect | null>();

function inkBounds(page: Page): Rect | null {
  let r = bounds.get(page);
  if (r === undefined) {
    r = page.strokes.length ? page.strokes.map(strokeBounds).reduce(union) : null;
    bounds.set(page, r);
  }
  return r;
}

export function Minimap({ session, engine, dark }: EditorContext) {
  const canvas = useRef<HTMLCanvasElement>(null);
  /** layout frozen while dragging, so the map doesn't slide under the finger */
  const drag = useRef<MinimapLayout | null>(null);
  useViewport(session.notebook.infinite ? engine : null);
  const page = session.pages[0];
  const { minimapCorner, minimap } = useStore(prefs);
  const shown = minimap && session.notebook.infinite;

  const current = (): MinimapLayout | null => {
    if (!engine || !page) return null;
    const { scale, offsetX, offsetY } = engine.viewport;
    const { width, height } = engine.size;
    const view = { left: -offsetX / scale, top: -offsetY / scale, right: (width - offsetX) / scale, bottom: (height - offsetY) / scale };
    return minimapLayout(inkBounds(page) ?? view, view, WIDTH, HEIGHT);
  };

  useEffect(() => {
    const el = canvas.current;
    const m = drag.current ?? current();
    const ctx = el?.getContext('2d');
    if (!el || !ctx || !m || !page || !engine) return;
    const dpr = window.devicePixelRatio || 1;
    const [w, h] = [Math.floor(WIDTH * dpr), Math.floor(HEIGHT * dpr)];
    if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    const draw = (r: Rect) => ctx.rect(r.left, r.top, r.right - r.left, r.bottom - r.top);
    if (inkBounds(page)) {
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.19)';
      ctx.beginPath();
      draw(m.content);
      ctx.fill();
    }
    const { scale, offsetX, offsetY } = engine.viewport;
    const { width, height } = engine.size;
    const toMap = (x: number, y: number): [number, number] => [m.ox + (x - m.world.left) * m.scale, m.oy + (y - m.world.top) * m.scale];
    const [left, top] = toMap(-offsetX / scale, -offsetY / scale);
    const [right, bottom] = toMap((width - offsetX) / scale, (height - offsetY) / scale);
    ctx.strokeStyle = dark ? '#0a84ff' : '#007aff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    draw({ left, top, right, bottom });
    ctx.stroke();
  });

  if (!shown) return null;

  const jump = (e: PointerEvent) => {
    const m = drag.current;
    if (!m || !engine) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    engine.centerOn(...minimapToWorld(m, e.clientX - rect.left, e.clientY - rect.top));
  };
  return (
    <div class={`minimap glass ${minimapCorner}`}>
      <small>КАРТА</small>
      <canvas ref={canvas} style={{ width: `${WIDTH}px`, height: `${HEIGHT}px` }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = current();
          jump(e);
        }}
        onPointerMove={jump}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)} />
    </div>
  );
}
