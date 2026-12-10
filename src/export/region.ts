/** What part of a notebook is exported, and at what size. Pure functions. */
import { layoutPages, pageAt } from '../engine/layout';
import type { Viewport } from '../engine/viewport';
import { strokeBounds, type Rect } from '../ink/geometry';
import { isInfinite } from '../model/library';
import type { Page } from '../model/types';
import { parsePageRange } from './range';

export type ExportScope = 'page' | 'range' | 'all';

const PAD = 60;
const EMPTY_CANVAS: Rect = { left: 0, top: 0, right: 800, bottom: 600 };
/** Safari refuses canvases above 16.7 megapixels. */
const MAX_PIXELS = 16_000_000;
/** A4 width: 595 pt over 1240 page units. */
const PT_PER_UNIT = 595 / 1240;
/** Largest page side PDF readers accept. */
const MAX_PT = 14400;

/** The A4 sheet (or PDF page), or the ink of an infinite canvas plus a margin. */
export function exportRegion(page: Page): Rect {
  if (!isInfinite(page)) return { left: 0, top: 0, right: page.width, bottom: page.height };
  const bounds = page.strokes.filter((s) => s.points.length > 0).map(strokeBounds);
  const content = bounds.length
    ? bounds.reduce((a, b) => ({
        left: Math.min(a.left, b.left),
        top: Math.min(a.top, b.top),
        right: Math.max(a.right, b.right),
        bottom: Math.max(a.bottom, b.bottom),
      }))
    : EMPTY_CANVAS;
  return { left: content.left - PAD, top: content.top - PAD, right: content.right + PAD, bottom: content.bottom + PAD };
}

/** Pixels per page unit: `wanted`, reduced to fit the longest side and the canvas limit. */
export function rasterScale(r: Rect, wanted: number, maxSide: number): number {
  const w = r.right - r.left;
  const h = r.bottom - r.top;
  return Math.min(wanted, maxSide / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)));
}

export function pdfSize(r: Rect): { width: number; height: number } {
  const w = r.right - r.left;
  const h = r.bottom - r.top;
  const k = Math.min(PT_PER_UNIT, MAX_PT / Math.max(w, h));
  return { width: w * k, height: h * k };
}

export function scopeIndices(scope: ExportScope, text: string, pageCount: number, current: number): number[] {
  if (scope === 'page') return [current];
  return parsePageRange(scope === 'all' ? 'all' : text, pageCount);
}

/** Index of the page in the middle of a screen `viewHeight` CSS pixels tall. */
export function currentPage(pages: readonly Page[], v: Viewport, viewHeight: number): number {
  return pageAt(layoutPages(pages), (viewHeight / 2 - v.offsetY) / v.scale);
}
