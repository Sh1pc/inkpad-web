import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { layoutPages, mostVisiblePage } from '../src/engine/layout';
import { decodeBackground, decodePage, encodeBody, encodePage, packBody } from '../src/format/pageCodec';
import { DocumentSession } from '../src/history/session';
import { emptyPage, parseLibrary } from '../src/model/library';
import type { Page } from '../src/model/types';
import { MemoryStore } from '../src/storage/fileStore';
import { IdbStore } from '../src/storage/idbStore';
import { NotebookRepository } from '../src/storage/repository';
import { point, stroke } from './helpers';

const ids = (p: Page) => p.strokes.map((s) => s.id);
const size = { width: 600, height: 800 };

describe('page bytes', () => {
  const page = { ...emptyPage('p', 'GRID'), strokes: [stroke('1', [point(1.1, 2.2, 0.31, 0.7), point(3, 4, 0.77)]), stroke('2')] };
  it('do not drift over many saves', () => {
    const first = encodePage(page);
    let bytes = first;
    for (let i = 0; i < 20; i++) bytes = encodePage(decodePage(bytes));
    expect(bytes).toEqual(first);
  });
  it('re-encode a changed copy of a loaded stroke', () => {
    const loaded = decodePage(encodePage(page));
    const moved = { ...loaded.strokes[0]!, id: '9', color: 7 };
    const again = decodePage(packBody(encodeBody({ ...loaded, strokes: [moved, loaded.strokes[1]!] })));
    expect(ids(again)).toEqual(['9', '2']);
    expect(again.strokes[0]!.color).toBe(7);
  });
  it('give the background without reading the strokes', () => {
    const background = { pdfFile: 'a.pdf', pdfPageIndex: 3, imageFile: null };
    expect(decodeBackground(encodePage({ ...page, background }))).toEqual(background);
    expect(decodeBackground(encodePage(page))).toBeNull();
  });
});

describe('storage', () => {
  it('reconnects after the browser dropped the database', async () => {
    const store = new IdbStore('lost');
    await store.write([{ path: 'a', data: new Uint8Array([1]) }]);
    (await (store as unknown as { db: Promise<IDBDatabase> }).db).close();
    await store.write([{ path: 'b', data: new Uint8Array([2]) }]);
    expect(await store.list('')).toEqual(['a', 'b']);
  });

  it('two open windows do not erase each other’s notebooks', async () => {
    const store = new MemoryStore();
    const one = new NotebookRepository(store);
    const two = new NotebookRepository(store);
    await Promise.all([one.load(), two.load()]);
    await one.createNotebook('Первая', 'GRID');
    await two.createNotebook('Вторая', 'GRID');
    const fresh = new NotebookRepository(store);
    await fresh.load();
    expect(fresh.library.notebooks.map((n) => n.title)).toEqual(['Первая', 'Вторая']);
  });

  it('deletes PDF and audio files nobody needs any more', async () => {
    const store = new MemoryStore();
    const repo = new NotebookRepository(store);
    const a = await repo.createPdfNotebook('A', new Uint8Array([1]), [size, size]);
    const b = await repo.createPdfNotebook('B', new Uint8Array([2]), [size]);
    await repo.setSidePdf(b.id, new Uint8Array([3]));
    await repo.setSidePdf(b.id, new Uint8Array([4]));
    expect(await store.list('assets/')).toHaveLength(3);
    await repo.deletePage(a.id, a.pageIds[0]!);
    expect(await store.list('assets/')).toHaveLength(3);
    await repo.deleteNotebook(a.id);
    expect(await store.list('assets/')).toHaveLength(2);
    expect(await store.list('pages/')).toHaveLength(1);
    await repo.deleteNotebook(b.id);
    expect(await store.list('')).toEqual(['library.json']);
  });

  it('keeps a file that another notebook still shows', async () => {
    const store = new MemoryStore();
    const repo = new NotebookRepository(store);
    const a = await repo.createPdfNotebook('A', new Uint8Array([1]), [size]);
    const b = await repo.createNotebook('B', 'BLANK');
    const { background } = await repo.loadPage(a.pageIds[0]!);
    await repo.savePage(b.id, { ...(await repo.loadPage(b.pageIds[0]!)), background });
    await repo.deleteNotebook(a.id);
    expect(await store.list('assets/')).toHaveLength(1);
  });
});

describe('undo', () => {
  const open = async () => {
    const repo = new NotebookRepository(new MemoryStore());
    const nb = await repo.createNotebook('Т', 'GRID');
    return DocumentSession.open(repo, nb.id);
  };
  it('puts erased strokes back where they were', async () => {
    const session = await open();
    const id = session.pages[0]!.id;
    const strokes = ['1', '2', '3', '4'].map((s) => stroke(s));
    session.commit(id, { type: 'add', strokes });
    session.commit(id, { type: 'remove', strokes: [strokes[0]!, strokes[2]!] });
    session.undo();
    expect(ids(session.pages[0]!)).toEqual(['1', '2', '3', '4']);
    session.redo();
    expect(ids(session.pages[0]!)).toEqual(['2', '4']);
  });
  it('forgets the history of a deleted page', async () => {
    const session = await open();
    await session.addPage();
    session.commit(session.pages[0]!.id, { type: 'add', strokes: [stroke('1')] });
    session.commit(session.pages[1]!.id, { type: 'add', strokes: [stroke('2')] });
    await session.deletePage(session.pages[1]!.id);
    session.undo();
    expect(ids(session.pages[0]!)).toEqual([]);
    expect(session.canUndo).toBe(false);
  });
});

describe('the page on screen', () => {
  const layout = layoutPages(['a', 'b', 'c'].map((id) => emptyPage(id, 'GRID')));
  it('is the one that takes most of it', () => {
    expect(mostVisiblePage(layout, -100, 900)).toBe(0);
    expect(mostVisiblePage(layout, 1600, 2600)).toBe(1);
    expect(mostVisiblePage(layout, layout.tops[1]! - 100, 9000)).toBe(1);
    expect(mostVisiblePage(layout, 90000, 91000)).toBe(2);
  });
});

describe('lecture times', () => {
  it('are whole milliseconds, as Android expects', () => {
    const recordings = [{ id: 'r', file: 'r.mp4', startedAt: 10.6, durationMs: 2777.7, marks: { '1': 5.2 } }];
    const lib = parseLibrary(JSON.stringify({ notebooks: [{ id: 'n', pageIds: ['p'], recordings }] }));
    expect(lib.notebooks[0]!.recordings[0]).toMatchObject({ startedAt: 11, durationMs: 2778, marks: { '1': 5 } });
  });
});
