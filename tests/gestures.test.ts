import { describe, expect, it } from 'vitest';
import { isPalmTouch } from '../src/engine/gestures';

describe('palm rejection', () => {
  it('accepts a fingertip when the pen has not been used', () => {
    expect(isPalmTouch(20, null)).toBe(false);
  });
  it('rejects a wide contact', () => {
    expect(isPalmTouch(90, null)).toBe(true);
  });
  it('rejects a touch right after the pen lifted, accepts it later', () => {
    expect(isPalmTouch(20, 100)).toBe(true);
    expect(isPalmTouch(20, 2000)).toBe(false);
  });
});
