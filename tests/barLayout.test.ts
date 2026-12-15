import { describe, expect, it } from 'vitest';
import { inlineCount } from '../src/ui/editor/barLayout';

describe('top bar overflow', () => {
  it('keeps everything inline when there is room', () => {
    expect(inlineCount(10, 1000)).toBe(10);
  });
  it('moves the lowest priority actions into the menu and reserves a slot for it', () => {
    expect(inlineCount(10, 300)).toBe(5); // (300 - 44) / 44
  });
  it('can push everything into the menu', () => {
    expect(inlineCount(10, 40)).toBe(0);
    expect(inlineCount(10, -100)).toBe(0);
  });
});
