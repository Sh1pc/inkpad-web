import { describe, expect, it } from 'vitest';
import { Gestures } from '../src/engine/gestures';
import { layoutPages, pageAt, PAGE_GAP } from '../src/engine/layout';
import { orientationFromAzimuth, tiltFromAltitude } from '../src/engine/pointer';
import { StrokeIndex } from '../src/engine/strokeIndex';
import { fitWidth, toDoc, zoomAround } from '../src/engine/viewport';
import { emptyPage } from '../src/model/library';
import { defaultToolSettings, styleOf, withColor, withOpacity, withTool } from '../src/state/toolSettings';
import { diffCommand, erasePartial, eraseWhole } from '../src/tools/eraser';
import { applyCommand } from '../src/history/commands';
import { point, stroke } from './helpers';

describe('viewport and layout', () => {
  it('zooms around a fixed screen point', () => {
    const v = fitWidth(1000, 1240, 20);
    const z = zoomAround(v, 300, 400, 2);
    expect(toDoc(z, 300, 400)[0]).toBeCloseTo(toDoc(v, 300, 400)[0]);
    expect(toDoc(z, 300, 400)[1]).toBeCloseTo(toDoc(v, 300, 400)[1]);
  });
  it('stacks pages and finds the one under a point', () => {
    const l = layoutPages([emptyPage('a', 'GRID'), emptyPage('b', 'GRID')]);
    expect(l.tops).toEqual([0, 1754 + PAGE_GAP]);
    expect(pageAt(l, -10)).toBe(0);
    expect(pageAt(l, 2000)).toBe(1);
    expect(layoutPages([emptyPage('a', 'GRID', true)]).infinite).toBe(true);
  });
});

describe('spatial index', () => {
  it('returns only nearby strokes in drawing order', () => {
    const near = stroke('1', [point(10, 10), point(20, 20)]);
    const far = stroke('2', [point(5000, 5000), point(5010, 5000)]);
    const huge = stroke('3', [point(-9000, 0), point(9000, 9000)]);
    const top = stroke('4', [point(15, 15), point(16, 16)]);
    const index = new StrokeIndex([near, far, huge, top]);
    expect(index.query({ left: 0, top: 0, right: 100, bottom: 100 }).map((s) => s.id)).toEqual(['1', '3', '4']);
  });
});

describe('eraser', () => {
  const line = stroke('1', Array.from({ length: 21 }, (_, i) => point(i * 10, 0)));
  const page = { ...emptyPage('p', 'GRID'), strokes: [line] };
  it('removes whole strokes it touches', () => {
    expect(eraseWhole(page, 100, 5, 8)).toMatchObject({ type: 'remove' });
    expect(eraseWhole(page, 100, 100, 8)).toBeNull();
  });
  it('cuts a stroke in two', () => {
    const after = applyCommand(page, erasePartial(page, 100, 0, 15)!);
    expect(after.strokes).toHaveLength(2);
    expect(diffCommand(page, after)).toMatchObject({ type: 'replace', removed: [line] });
    expect(diffCommand(page, page)).toBeNull();
  });
});

describe('gestures and pen angles', () => {
  it('two-finger tap is undo, three is redo, a pinch zooms', () => {
    const g = new Gestures();
    g.down(1, 0, 0, 0);
    g.down(2, 100, 0, 10);
    g.up(1, 100);
    expect(g.up(2, 110)).toBe('undo');
    g.down(1, 0, 0, 0);
    g.down(2, 50, 0, 0);
    g.down(3, 100, 0, 0);
    g.up(1, 50);
    g.up(2, 50);
    expect(g.up(3, 60)).toBe('redo');
    g.down(1, 0, 0, 0);
    g.down(2, 100, 0, 0);
    expect(g.move(2, 200, 0)!.zoom).toBeCloseTo(2);
    g.up(1, 50);
    expect(g.up(2, 60)).toBeNull();
  });
  it('converts Safari angles to Android ones', () => {
    expect(tiltFromAltitude(Math.PI / 2)).toBe(0);
    expect(tiltFromAltitude(0)).toBeCloseTo(Math.PI / 2);
    expect(orientationFromAzimuth(0)).toBeCloseTo(Math.PI / 2);
    expect(orientationFromAzimuth(Math.PI)).toBeCloseTo(-Math.PI / 2);
  });
});

describe('tool settings', () => {
  it('remembers style per tool and keeps opacity on colour change', () => {
    let s = withTool(defaultToolSettings, 'HIGHLIGHTER');
    s = withColor(s, 0xff123456 | 0);
    expect(styleOf(s).color >>> 0).toBe(0x66123456);
    expect(s.favoriteColors[0]! >>> 0).toBe(0xff123456);
    expect(styleOf(withOpacity(s, 1)).color >>> 0).toBe(0xff123456);
    expect(styleOf(s, 'PEN').color >>> 0).toBe(0xff000000);
    expect(s.previousTool).toBe('PEN');
  });
});
