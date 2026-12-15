import { describe, expect, it } from 'vitest';
import { defaultPrefs } from '../src/state/prefs';
import { clampSplit, paneSide } from '../src/ui/editor/pdfLayout';

describe('PDF pane layout', () => {
  it('uses separate sides for each orientation', () => {
    const p = { ...defaultPrefs, pdfSide: 'right' as const, pdfSidePortrait: 'bottom' as const };
    expect(paneSide(false, p)).toBe('right');
    expect(paneSide(true, p)).toBe('bottom');
  });
  it('defaults to the top in portrait', () => {
    expect(paneSide(true, defaultPrefs)).toBe('top');
  });
  it('keeps both parts usable', () => {
    expect(clampSplit(0.01)).toBe(0.2);
    expect(clampSplit(0.99)).toBe(0.8);
    expect(clampSplit(NaN)).toBe(0.4);
  });
});
