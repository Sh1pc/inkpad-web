import { describe, expect, it } from 'vitest';
import { applyCommand, invert } from '../src/history/commands';
import { emptyPage } from '../src/model/library';
import {
  cloneStrokes,
  dragTransform,
  hitSelection,
  pointInPolygon,
  recolorStrokes,
  selectByLasso,
  selectionBounds,
  transformStrokes,
} from '../src/tools/lassoGeometry';
import { point, stroke } from './helpers';

const square = [[0, 0], [100, 0], [100, 100], [0, 100]] as const;
const box = { left: 0, top: 0, right: 100, bottom: 100 };

describe('lasso selection', () => {
  it('tests points against a polygon', () => {
    expect(pointInPolygon(50, 50, square)).toBe(true);
    expect(pointInPolygon(150, 50, square)).toBe(false);
  });
  it('selects strokes with at least half of their points inside', () => {
    const page = {
      ...emptyPage('p', 'BLANK'),
      strokes: [
        stroke('in', [point(10, 10), point(20, 20)]),
        stroke('half', [point(90, 50), point(200, 50)]),
        stroke('mostly-out', [point(90, 60), point(200, 60), point(300, 60)]),
        stroke('out', [point(500, 500), point(510, 500)]),
      ],
    };
    expect(selectByLasso(page, square).map((s) => s.id)).toEqual(['in', 'half']);
    expect(selectByLasso(page, square.slice(0, 2))).toEqual([]);
  });
  it('has no bounds for an empty selection', () => {
    expect(selectionBounds([])).toBeNull();
  });
});

describe('selection changes', () => {
  const s = stroke('1', [point(10, 10), point(20, 30)]);

  it('scales around a pivot, then moves; widths scale too', () => {
    const [t] = transformStrokes([s], { dx: 5, dy: 0, scale: 2, px: 10, py: 10 });
    expect(t!.points.map((p) => [p.x, p.y])).toEqual([[15, 10], [35, 50]]);
    expect(t!.baseWidth).toBe(6);
    expect(t!.id).toBe('1');
    expect(s.points[0]!.x).toBe(10);
  });
  it('is undoable as a replace command', () => {
    const page = { ...emptyPage('p', 'BLANK'), strokes: [s] };
    const added = transformStrokes([s], { dx: 5, dy: 5, scale: 1, px: 0, py: 0 });
    const cmd = { type: 'replace', removed: [s], added } as const;
    expect(applyCommand(applyCommand(page, cmd), invert(cmd)).strokes).toEqual([s]);
  });
  it('recolours keeping each stroke opacity', () => {
    const marker = { ...s, color: 0x66ffcc00 };
    expect(recolorStrokes([marker], 0xff007aff | 0)[0]!.color).toBe(0x66007aff);
  });
  it('clones with new ids and an offset', () => {
    const [c] = cloneStrokes([s], 24, 24, () => 'new');
    expect(c!.id).toBe('new');
    expect(c!.points[0]).toMatchObject({ x: 34, y: 34 });
  });
});

describe('dragging a selection', () => {
  it('finds the corner handle, the inside and the outside', () => {
    expect(hitSelection(box, 112, 108, 1)).toBe('scale');
    expect(hitSelection(box, 50, 50, 1)).toBe('move');
    expect(hitSelection(box, 300, 50, 1)).toBeNull();
  });
  it('keeps the handle the same size on screen when zoomed', () => {
    expect(hitSelection(box, 125, 125, 4)).toBeNull();
    expect(hitSelection(box, 125, 125, 0.5)).toBe('scale');
  });
  it('moves by the pen delta', () => {
    expect(dragTransform('move', box, [10, 10], [30, 15])).toEqual({ dx: 20, dy: 5, scale: 1, px: 0, py: 0 });
  });
  it('scales from the top-left corner, within limits', () => {
    expect(dragTransform('scale', box, [100, 100], [200, 200]).scale).toBeCloseTo(2);
    expect(dragTransform('scale', box, [100, 100], [0, 0]).scale).toBe(0.1);
  });
});
