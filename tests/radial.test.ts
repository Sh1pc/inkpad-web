import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LongPress } from '../src/engine/longPress';
import { minimapLayout, minimapToWorld } from '../src/engine/minimapGeometry';
import { radialHit } from '../src/engine/radialGeometry';
import { trailAlpha } from '../src/tools/laser';

const ring = { innerR: 30, ringR: 70, outerR: 140, outerCount: 8, innerCount: 4 };

describe('radial menu geometry', () => {
  it('has a dead centre', () => {
    expect(radialHit(ring, 5, 5)).toBeNull();
  });
  it('numbers sectors clockwise from the top', () => {
    expect(radialHit(ring, 0, -100)).toEqual({ outer: true, index: 0 });
    expect(radialHit(ring, 100, 0)).toEqual({ outer: true, index: 2 });
    expect(radialHit(ring, 0, 100)).toEqual({ outer: true, index: 4 });
    expect(radialHit(ring, -100, -2)).toEqual({ outer: true, index: 6 });
  });
  it('wraps around just left of the top', () => {
    expect(radialHit(ring, -5, -100)).toEqual({ outer: true, index: 0 });
  });
  it('has an inner ring of colours', () => {
    expect(radialHit(ring, 50, 0)).toEqual({ outer: false, index: 1 });
  });
  it('picks nothing beyond the ring', () => {
    expect(radialHit(ring, 900, 0)).toBeNull();
    expect(radialHit(ring, 141, 0)).toBeNull();
  });
  it('allows slop beyond the ring', () => {
    expect(radialHit({ ...ring, slop: 20 }, 150, 0)).toEqual({ outer: true, index: 2 });
  });
});

describe('long press', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('fires after holding still, tolerating tremor', () => {
    const fire = vi.fn();
    const press = new LongPress();
    press.start(100, 100, fire);
    press.move(104, 103);
    vi.advanceTimersByTime(460);
    expect(fire).toHaveBeenCalledOnce();
  });
  it('is cancelled by a real movement', () => {
    const fire = vi.fn();
    const press = new LongPress();
    press.start(100, 100, fire);
    press.move(130, 100);
    press.move(100, 100);
    vi.advanceTimersByTime(1000);
    expect(fire).not.toHaveBeenCalled();
  });
  it('can be cancelled and restarted', () => {
    const first = vi.fn();
    const second = vi.fn();
    const press = new LongPress();
    press.start(0, 0, first);
    press.start(0, 0, second);
    vi.advanceTimersByTime(460);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
    press.start(0, 0, first);
    press.cancel();
    vi.advanceTimersByTime(1000);
    expect(first).not.toHaveBeenCalled();
  });
});

describe('minimap', () => {
  const content = { left: 0, top: 0, right: 1000, bottom: 500 };
  const view = { left: 1000, top: 0, right: 2000, bottom: 500 };

  it('fits ink and the visible area into the box, centred', () => {
    const m = minimapLayout(content, view, 200, 100);
    expect(m.scale).toBeCloseTo(0.1);
    expect(m.content).toEqual({ left: 0, top: 25, right: 100, bottom: 75 });
    expect(m.view).toEqual({ left: 100, top: 25, right: 200, bottom: 75 });
  });
  it('maps a tap back to canvas coordinates', () => {
    expect(minimapToWorld(minimapLayout(content, view, 200, 100), 100, 50)).toEqual([1000, 250]);
  });
});

describe('laser trail', () => {
  it('fades out in 1.4 seconds', () => {
    expect(trailAlpha(1000, 1000)).toBe(1);
    expect(trailAlpha(1700, 1000)).toBeCloseTo(0.5);
    expect(trailAlpha(5000, 1000)).toBe(0);
  });
});
