import { describe, expect, it } from 'vitest';
import { buildPdf } from '../src/export/pdfWriter';
import { datedFileName, parsePageRange, safeFileName } from '../src/export/range';
import { currentPage, exportRegion, pdfSize, rasterScale, scopeIndices } from '../src/export/region';
import { emptyPage } from '../src/model/library';
import type { Page, Stroke } from '../src/model/types';

const point = (x: number, y: number) => ({ x, y, pressure: 0.5, tilt: 0, orientation: 0, t: 0 });
const stroke = (x1: number, y1: number, x2: number, y2: number): Stroke => ({
  id: '1',
  tool: 'BALLPOINT',
  color: 0xff000000 | 0,
  baseWidth: 4,
  points: [point(x1, y1), point(x2, y2)],
});

describe('page ranges', () => {
  it('parses lists and ranges into sorted unique indices', () => {
    expect(parsePageRange('1-3, 5', 6)).toEqual([0, 1, 2, 4]);
    expect(parsePageRange('5; 2–3, 2', 6)).toEqual([1, 2, 4]);
    expect(parsePageRange(' Все ', 3)).toEqual([0, 1, 2]);
  });

  it('explains what is wrong', () => {
    expect(() => parsePageRange('  ', 3)).toThrow('Не указаны страницы');
    expect(() => parsePageRange(',', 3)).toThrow('Не указаны страницы');
    expect(() => parsePageRange('1-a', 3)).toThrow('Не понял «1-a»');
    expect(() => parsePageRange('1-2-3', 3)).toThrow('Не понял');
    expect(() => parsePageRange('1-', 3)).toThrow('Не понял');
    expect(() => parsePageRange('4', 3)).toThrow('всего 3');
    expect(() => parsePageRange('3-1', 3)).toThrow('всего 3');
    expect(() => parsePageRange('0', 3)).toThrow('всего 3');
  });

  it('picks pages for each scope', () => {
    expect(scopeIndices('page', '', 5, 2)).toEqual([2]);
    expect(scopeIndices('all', '', 3, 2)).toEqual([0, 1, 2]);
    expect(scopeIndices('range', '2-3', 3, 0)).toEqual([1, 2]);
  });

  it('makes safe file names', () => {
    expect(safeFileName('  a/b:c?  ')).toBe('a_b_c_');
    expect(safeFileName('   ')).toBe('inkpad');
    expect(safeFileName('x'.repeat(80))).toHaveLength(60);
    expect(datedFileName('Матан', new Date(2026, 11, 5).getTime())).toBe('Матан 2026-12-05');
  });
});

describe('export area', () => {
  it('is the whole sheet for a paged notebook', () => {
    const page = { ...emptyPage('p', 'LINED'), strokes: [stroke(-50, 0, 10, 10)] };
    expect(exportRegion(page)).toEqual({ left: 0, top: 0, right: 1240, bottom: 1754 });
  });

  it('wraps the ink of an infinite canvas with a margin', () => {
    const page: Page = { ...emptyPage('p', 'GRID', true), strokes: [stroke(-500, 100, -400, 120), stroke(900, 700, 1000, 800)] };
    const r = exportRegion(page);
    expect(r.left).toBeLessThanOrEqual(-560);
    expect(r.left).toBeGreaterThan(-580);
    expect(r.top).toBeLessThanOrEqual(40);
    expect(r.right).toBeGreaterThanOrEqual(1060);
    expect(r.bottom).toBeGreaterThanOrEqual(860);
  });

  it('has a default area for an empty infinite canvas', () => {
    expect(exportRegion(emptyPage('p', 'GRID', true))).toEqual({ left: -60, top: -60, right: 860, bottom: 660 });
  });

  it('limits the raster by side and by canvas area', () => {
    const a4 = { left: 0, top: 0, right: 1240, bottom: 1754 };
    expect(rasterScale(a4, 2, 4096)).toBe(2);
    expect(rasterScale(a4, 4, 4096)).toBeCloseTo(4096 / 1754);
    const huge = { left: 0, top: 0, right: 40000, bottom: 40000 };
    const s = rasterScale(huge, 2, 100000);
    expect(40000 * s * 40000 * s).toBeLessThanOrEqual(16_000_001);
  });

  it('keeps A4 width in the PDF', () => {
    const size = pdfSize({ left: 0, top: 0, right: 1240, bottom: 1754 });
    expect(size.width).toBeCloseTo(595);
    expect(size.height).toBeCloseTo(841.6, 0);
  });

  it('shrinks pages that exceed the PDF size limit', () => {
    const size = pdfSize({ left: 0, top: 0, right: 100000, bottom: 1000 });
    expect(size.width).toBeCloseTo(14400);
    expect(size.height).toBeCloseTo(144);
  });

  it('finds the page in the middle of the screen', () => {
    const pages = [emptyPage('a', 'BLANK'), emptyPage('b', 'BLANK'), emptyPage('c', 'BLANK')];
    expect(currentPage(pages, { scale: 1, offsetX: 0, offsetY: 0 }, 1000)).toBe(0);
    expect(currentPage(pages, { scale: 0.5, offsetX: 0, offsetY: -900 }, 1000)).toBe(1);
    expect(currentPage(pages, { scale: 1, offsetX: 0, offsetY: -99999 }, 1000)).toBe(2);
  });
});

describe('pdf writer', () => {
  it('writes one page per image with a correct cross-reference table', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const image = { jpeg, pixelWidth: 10, pixelHeight: 20, width: 595, height: 842 };
    const bytes = buildPdf([image, { ...image, width: 300, height: 200 }]);
    const text = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
    expect(text.startsWith('%PDF-1.')).toBe(true);
    expect(text.endsWith('%%EOF\n')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text).toContain('/MediaBox [0 0 300 200]');
    const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xref, xref + 4)).toBe('xref');
    const offsets = [...text.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offsets.forEach((at, i) => expect(text.slice(at).startsWith(`${i + 1} 0 obj`)).toBe(true));
    expect(offsets).toHaveLength(8);
  });

  it('refuses an empty document', () => {
    expect(() => buildPdf([])).toThrow();
  });
});
