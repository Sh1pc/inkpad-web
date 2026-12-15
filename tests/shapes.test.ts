import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditCommand } from '../src/history/commands';
import { recognize, shapeToStroke } from '../src/ink/shapeRecognizer';
import { emptyPage } from '../src/model/library';
import type { InkPoint, Page } from '../src/model/types';
import { beginInk } from '../src/tools/inkTool';
import { detectScratchOut } from '../src/tools/scratchOut';
import type { ToolEnv } from '../src/tools/types';
import { point, stroke } from './helpers';

/** Points every few units along a polyline, like a pen would report them. */
function path(...corners: [number, number][]): InkPoint[] {
  const out: InkPoint[] = [];
  for (let i = 0; i < corners.length - 1; i++) {
    const [ax, ay] = corners[i]!;
    const [bx, by] = corners[i + 1]!;
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 5));
    for (let k = 0; k < n; k++) out.push(point(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n));
  }
  out.push(point(...corners[corners.length - 1]!));
  return out;
}

const ellipse = (rx: number, ry: number) =>
  Array.from({ length: 61 }, (_, k) => point(200 + rx * Math.cos((k / 60) * 2 * Math.PI), 200 + ry * Math.sin((k / 60) * 2 * Math.PI)));

describe('shape recognition', () => {
  it('recognises a slightly wobbly line', () => {
    expect(recognize(path([0, 0], [100, 3], [200, 0]))).toMatchObject({ type: 'line', x1: 0, y1: 0, x2: 200, y2: 0 });
  });
  it('recognises a rectangle and a triangle', () => {
    const rect = recognize(path([0, 0], [200, 0], [200, 120], [0, 120], [0, 2]));
    expect(rect?.type).toBe('polygon');
    expect(rect?.type === 'polygon' && rect.points.length).toBe(4);
    const tri = recognize(path([0, 0], [200, 0], [100, 150], [2, 2]));
    expect(tri?.type === 'polygon' && tri.points.length).toBe(3);
  });
  it('recognises a circle and an ellipse', () => {
    expect(recognize(ellipse(100, 96))?.type).toBe('circle');
    expect(recognize(ellipse(150, 70))?.type).toBe('ellipse');
  });
  it('recognises an arrow drawn in one stroke', () => {
    const a = recognize(path([0, 0], [300, 0], [265, -25], [300, 0], [265, 25]));
    expect(a).toMatchObject({ type: 'arrow', x1: 0, x2: 300 });
  });
  it('leaves tiny marks and free-hand curves alone', () => {
    expect(recognize(path([0, 0], [8, 0]))).toBeNull();
    expect(recognize(path([0, 0], [50, 80], [100, 0], [150, 80], [200, 0], [250, 80]))).toBeNull();
  });
  it('builds a clean stroke that keeps the style', () => {
    const template = stroke('7', path([0, 0], [100, 0]));
    const clean = shapeToStroke({ type: 'line', x1: 0, y1: 0, x2: 100, y2: 0 }, template);
    expect(clean).toMatchObject({ id: '7', baseWidth: 3 });
    expect(clean.points.length).toBeGreaterThan(10);
    expect(clean.points.every((p) => p.y === 0 && p.pressure === 0.5)).toBe(true);
  });
});

const word = stroke('word', path([20, 20], [60, 30], [100, 20]));
const scribble = path([10, 15], [110, 20], [15, 25], [110, 30], [10, 35]);
const written: Page = { ...emptyPage('p', 'BLANK'), strokes: [word] };

describe('scratch-out', () => {
  it('erases ink covered by a zigzag', () => {
    expect(detectScratchOut(stroke('z', scribble), written)).toEqual({ type: 'remove', strokes: [word] });
  });
  it('ignores a zigzag over empty paper', () => {
    expect(detectScratchOut(stroke('z', scribble), emptyPage('p', 'BLANK'))).toBeNull();
  });
  it('ignores an ordinary underline', () => {
    expect(detectScratchOut(stroke('u', path([10, 25], [110, 25])), written)).toBeNull();
  });
});

function fakeEnv(page: Page, extra: Partial<ToolEnv> = {}) {
  const committed: EditCommand[] = [];
  const env: ToolEnv = {
    page,
    style: { color: 0xff000000 | 0, width: 3 },
    dark: false,
    scale: 1,
    startInk: () => ({ add: () => {}, drawTip: () => {} }),
    preview: () => {},
    commit: (c) => void committed.push(c),
    overlay: () => {},
    ...extra,
  };
  return { env, committed };
}

describe('ink tool gestures', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const draw = (env: ToolEnv, points: InkPoint[], holdMs = 0) => {
    const session = beginInk('PEN', env, points[0]!, () => 'new');
    session.move(points.slice(1), []);
    vi.advanceTimersByTime(holdMs);
    session.end();
  };
  const bent = path([0, 0], [100, 4], [200, 0]);

  it('straightens a stroke when the pen is held at its end', () => {
    const { env, committed } = fakeEnv(emptyPage('p', 'BLANK'));
    draw(env, bent, 700);
    const cmd = committed[0]!;
    expect(cmd.type === 'add' && cmd.strokes[0]!.points.every((p) => p.y === 0)).toBe(true);
  });
  it('keeps the hand-drawn stroke without a hold', () => {
    const { env, committed } = fakeEnv(emptyPage('p', 'BLANK'));
    draw(env, bent, 100);
    const cmd = committed[0]!;
    expect(cmd.type === 'add' && cmd.strokes[0]!.points.some((p) => p.y > 0)).toBe(true);
  });
  it('does not snap when hold-to-shape is off', () => {
    const { env, committed } = fakeEnv(emptyPage('p', 'BLANK'), { holdToShape: false });
    draw(env, bent, 700);
    const cmd = committed[0]!;
    expect(cmd.type === 'add' && cmd.strokes[0]!.points.some((p) => p.y > 0)).toBe(true);
  });
  it('does not snap a pen that has only just touched down', () => {
    const { env, committed } = fakeEnv(emptyPage('p', 'BLANK'));
    draw(env, [point(0, 0)], 700);
    expect(committed[0]).toMatchObject({ type: 'add' });
  });
  it('erases instead of drawing when scratch-out is on', () => {
    const { env, committed } = fakeEnv(written, { scratchOut: true });
    draw(env, scribble);
    expect(committed).toEqual([{ type: 'remove', strokes: [word] }]);
  });
  it('draws the zigzag when scratch-out is off', () => {
    const { env, committed } = fakeEnv(written, { scratchOut: false });
    draw(env, scribble);
    expect(committed[0]!.type).toBe('add');
  });
});
