/** Where the PDF sits and how much of the screen it takes. Pure. */
import type { Prefs } from '../../state/prefs';

export type PaneSide = 'left' | 'right' | 'top' | 'bottom';

export const MIN_SPLIT = 0.2;
export const MAX_SPLIT = 0.8;

export const paneSide = (portrait: boolean, p: Pick<Prefs, 'pdfSide' | 'pdfSidePortrait'>): PaneSide =>
  portrait ? p.pdfSidePortrait : p.pdfSide;

export const clampSplit = (v: number): number => (Number.isFinite(v) ? Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, v)) : 0.4);
