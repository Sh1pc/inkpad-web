import { zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildBackup, readBackup } from '../src/format/backup';
import { decodePage, encodePage } from '../src/format/pageCodec';
import { emptyPage, normalizeNotebook, parseLibrary } from '../src/model/library';
import type { Page } from '../src/model/types';
import { point, stroke } from './helpers';

const page: Page = {
  ...emptyPage('page-1', 'CORNELL'),
  background: { pdfFile: 'лекция.pdf', pdfPageIndex: 3, imageFile: null },
  strokes: [
    { ...stroke('1765400000000123', [point(1.5, 2.5, 0.25, 0.4), { ...point(3, 4, 1), t: 1016, orientation: -2 }]), tool: 'PENCIL' },
    { ...stroke('9223372036854775000'), color: 0x66ffcc00, tool: 'HIGHLIGHTER' },
  ],
};

describe('.inkp codec', () => {
  it('round-trips a page, keeping int64 ids exactly', () => {
    const back = decodePage(encodePage(page));
    expect(back.id).toBe('page-1');
    expect(back.template).toBe('CORNELL');
    expect(back.background).toEqual(page.background);
    expect(back.strokes.map((s) => s.id)).toEqual(['1765400000000123', '9223372036854775000']);
    expect(back.strokes.map((s) => s.tool)).toEqual(['PENCIL', 'HIGHLIGHTER']);
    expect(back.strokes[1]!.color).toBe(0x66ffcc00);
    const p = back.strokes[0]!.points[1]!;
    expect(p.x).toBe(3);
    expect(p.t).toBe(1016);
    expect(p.pressure).toBeCloseTo(1, 4);
    expect(p.orientation).toBeCloseTo(-2, 3);
    expect(back.strokes[0]!.points[0]!.tilt).toBeCloseTo(0.4, 3);
  });

  it('reads bytes laid out exactly as Android writes them', () => {
    const body = new DataView(new ArrayBuffer(4 + 1 + 4 + 4 + 1 + 1 + 4 + 8 + 1 + 4 + 4 + 4 + 8 + 18));
    let o = 0;
    const i32 = (v: number) => (body.setInt32(o, v), (o += 4));
    const f32 = (v: number) => (body.setFloat32(o, v), (o += 4));
    const u8 = (v: number) => void body.setUint8(o++, v);
    const u16 = (v: number) => (body.setUint16(o, v), (o += 2));
    const i64 = (v: bigint) => (body.setBigInt64(o, v), (o += 8));
    i32(1); u8('a'.charCodeAt(0)); f32(1240); f32(1754); u8(2); u8(0); i32(1);
    i64(42n); u8(1); i32(-16777216); f32(2.5); i32(1); i64(5000n);
    f32(10); f32(20); u16(65535); u16(0); u16(32767); i32(7);
    const packed = zlibSync(new Uint8Array(body.buffer));
    const file = new Uint8Array(12 + packed.length);
    const head = new DataView(file.buffer);
    head.setInt32(0, 0x494e4b50); head.setInt32(4, 1); head.setInt32(8, body.byteLength);
    file.set(packed, 12);

    const p = decodePage(file);
    expect(p).toMatchObject({ id: 'a', width: 1240, height: 1754, template: 'GRID', background: null });
    expect(p.strokes[0]).toMatchObject({ id: '42', tool: 'BALLPOINT', color: -16777216, baseWidth: 2.5 });
    expect(p.strokes[0]!.points[0]).toMatchObject({ x: 10, y: 20, pressure: 1, tilt: 0, t: 5007 });
  });

  it('rejects foreign, newer and truncated files', () => {
    expect(() => decodePage(new Uint8Array(20))).toThrow();
    const bytes = encodePage(page);
    expect(() => decodePage(bytes.subarray(0, 20))).toThrow();
    const newer = bytes.slice();
    new DataView(newer.buffer).setInt32(4, 2);
    expect(() => decodePage(newer)).toThrow(/версия/);
  });
});

describe('library.json', () => {
  it('fills defaults and keeps unknown fields', () => {
    const lib = parseLibrary('{"notebooks":[{"id":"n","pageIds":["p"],"future":7}],"folders":[{"id":"f","name":"M"}]}');
    expect(lib.notebooks[0]).toMatchObject({ folderId: null, infinite: false, future: 7 });
    expect(lib.folders[0]!.parentId).toBeNull();
  });

  it('rejects garbage', () => {
    expect(() => parseLibrary('{"notebooks":[{}]}')).toThrow();
    expect(() => parseLibrary('nope')).toThrow();
  });
});

describe('.inkpad backup', () => {
  it('imports copies with new ids and remaps references', () => {
    const nb = normalizeNotebook({
      id: 'n1', title: 'Матан', pageIds: ['page-1'], folderId: 'f1', pageTitles: { 'page-1': 'Пределы' },
      sidePdf: 'лекция.pdf',
    });
    const zip = buildBackup(
      { version: 1, notebooks: [nb], folders: [{ id: 'f1', name: 'Учёба', parentId: null }] },
      new Map([['pages/page-1.inkp', encodePage(page)], ['assets/лекция.pdf', new Uint8Array([1, 2, 3])]]),
    );
    const { library, files } = readBackup(zip);
    const copy = library.notebooks[0]!;
    const pageId = copy.pageIds[0]!;
    expect(copy.id).not.toBe('n1');
    expect(pageId).not.toBe('page-1');
    expect(copy.folderId).toBe(library.folders[0]!.id);
    expect(copy.pageTitles).toEqual({ [pageId]: 'Пределы' });
    const decoded = decodePage(files.get(`pages/${pageId}.inkp`)!);
    expect(decoded.background!.pdfFile).toBe(copy.sidePdf);
    expect(files.get(`assets/${copy.sidePdf}`)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('keeps lecture recordings, their marks and the side PDF links', () => {
    const nb = normalizeNotebook({
      id: 'n1', pageIds: ['page-1'], sidePdf: 'a.pdf',
      recordings: [{ id: 'r1', file: 'r1.webm', startedAt: 5, durationMs: 9, marks: { s1: 100 } }],
      pdfLinks: [{ id: 'l1', pageId: 'page-1', pdfPage: 2, x: 0, y: 0, pdfY: 0 }],
    });
    const zip = buildBackup(
      { version: 1, notebooks: [nb], folders: [] },
      new Map([['pages/page-1.inkp', encodePage(page)], ['assets/r1.webm', new Uint8Array([9])], ['assets/a.pdf', new Uint8Array([1])]]),
    );
    const { library, files } = readBackup(zip);
    const copy = library.notebooks[0]!;
    expect(copy.recordings).toHaveLength(1);
    expect(copy.recordings[0]).toMatchObject({ id: 'r1', startedAt: 5, durationMs: 9, marks: { s1: 100 } });
    expect(files.get(`assets/${copy.recordings[0]!.file}`)).toEqual(new Uint8Array([9]));
    expect(copy.sidePdf).not.toBeNull();
    expect(copy.pdfLinks[0]!.pageId).toBe(copy.pageIds[0]);
  });
});
