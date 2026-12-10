import { describe, expect, it } from 'vitest';
import { distanceToStroke, outline, strokeBounds, widthAt } from '../src/ink/geometry';
import { smooth } from '../src/ink/smoothing';
import { point, stroke } from './helpers';

describe('widthAt (same formulas as Android)', () => {
  it('pen follows pressure', () => {
    expect(widthAt('PEN', 10, point(0, 0, 0))).toBeCloseTo(2);
    expect(widthAt('PEN', 10, point(0, 0, 1))).toBeCloseTo(13);
    expect(widthAt('PEN', 10, point(0, 0, 5))).toBeCloseTo(13);
  });
  it('ballpoint barely varies, highlighter is constant', () => {
    expect(widthAt('BALLPOINT', 10, point(0, 0, 0))).toBeCloseTo(9.5);
    expect(widthAt('BALLPOINT', 10, point(0, 0, 1))).toBeCloseTo(10.5);
    expect(widthAt('HIGHLIGHTER', 10, point(0, 0, 0.1))).toBe(40);
  });
  it('pencil widens with tilt', () => {
    expect(widthAt('PENCIL', 10, point(0, 0, 0.5, 0))).toBeCloseTo(9);
    expect(widthAt('PENCIL', 10, point(0, 0, 0.5, Math.PI / 2))).toBeCloseTo(22.5);
  });
});

describe('stroke geometry', () => {
  it('bounds include half the width', () => {
    const b = strokeBounds(stroke('1', [point(0, 0, 1), point(10, 0, 1)]));
    expect(b.left).toBeCloseTo(-1.95);
    expect(b.right).toBeCloseTo(11.95);
  });
  it('outline: two sides plus two round caps; a tap is a circle', () => {
    expect(outline(stroke('1', [point(0, 0), point(5, 0), point(10, 0)]))).toHaveLength(3 + 5 + 3 + 5);
    expect(outline(stroke('2', [point(1, 1)]))).toHaveLength(12);
    expect(outline(stroke('3', []))).toHaveLength(0);
  });
  it('distance to centre line', () => {
    expect(distanceToStroke(stroke('1'), 5, 4)).toBeCloseTo(4);
    expect(distanceToStroke(stroke('1'), 13, 4)).toBeCloseTo(5);
  });
});

describe('smoothing', () => {
  it('keeps endpoints and smooths the middle', () => {
    const out = smooth([point(0, 0), point(10, 10), point(20, 0)]);
    expect(out[0]).toMatchObject({ x: 0, y: 0 });
    expect(out[2]).toMatchObject({ x: 20, y: 0 });
    expect(out[1]!.x).toBeCloseTo(3.5);
  });
});
