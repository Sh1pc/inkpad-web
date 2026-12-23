import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildBackup, readBackup } from '../src/format/backup';
import { encodePage } from '../src/format/pageCodec';
import { DraftWriter } from '../src/lecture/drafts';
import { emptyPage, normalizeNotebook } from '../src/model/library';
import { linkFile, placeOnPage } from '../src/model/pdfLinks';
import { MemoryStore } from '../src/storage/fileStore';
import { NotebookRepository } from '../src/storage/repository';

const wait = () => new Promise((done) => setTimeout(done, 0));
const link = (id: string, pageId: string) => ({ id, pageId, x: 10, y: 20, pdfPage: 2, pdfY: 0.5 });

describe('interrupted lecture', () => {
  const start = async () => {
    const store = new MemoryStore();
    const repo = new NotebookRepository(store);
    const nb = await repo.createNotebook('Физика', 'GRID');
    const writer = new DraftWriter(repo, nb.id, { id: 'r', file: 'r.mp4', startedAt: 100 });
    writer.add(new Blob([new Uint8Array([1, 2])]), {}, 5000);
    await writer.settled();
    writer.add(new Blob([new Uint8Array([3])]), { s: 6000 }, 10000);
    await writer.settled();
    return { store, repo, nb };
  };

  it('is put together from the saved parts at the next start', async () => {
    const { store, nb } = await start();
    const next = new NotebookRepository(store);
    expect(await next.recoverRecordings(async () => false)).toEqual([{ title: 'Физика', durationMs: 10000 }]);
    expect(next.notebook(nb.id)!.recordings).toEqual([{ id: 'r', file: 'r.mp4', startedAt: 100, durationMs: 10000, marks: { s: 6000 }, recovered: true }]);
    expect(await next.readAsset('r.mp4')).toEqual(new Uint8Array([1, 2, 3]));
    expect(await store.list('recording/')).toEqual([]);
    expect(await next.recoverRecordings(async () => false)).toEqual([]);
  });

  it('is left alone while another window records it', async () => {
    const { store, repo } = await start();
    expect(await repo.recoverRecordings(async () => true)).toEqual([]);
    expect(await store.list('recording/')).toHaveLength(3);
  });

  it('leaves no parts behind when the recording ends normally', async () => {
    const { store, repo, nb } = await start();
    await repo.addRecording(nb.id, { id: 'r', file: 'r.mp4', startedAt: 100, durationMs: 11000, marks: {} }, new Uint8Array([1, 2, 3, 4]));
    expect(await store.list('recording/')).toEqual([]);
    expect(await repo.recoverRecordings(async () => false)).toEqual([]);
  });

  it('keeps every part when one save fails', async () => {
    const saved: number[][] = [];
    let fail = true;
    const writer = new DraftWriter({
      saveDraft: async (_draft, _part, bytes) => {
        if (fail) throw new Error('quota');
        saved.push([...bytes]);
      },
    }, 'n', { id: 'r', file: 'r.mp4', startedAt: 0 });
    writer.add(new Blob([new Uint8Array([1])]), {}, 1);
    await writer.settled();
    fail = false;
    writer.add(new Blob([new Uint8Array([2])]), {}, 2);
    await writer.settled();
    expect(saved).toEqual([[1, 2]]);
  });
});

describe('damaged backup', () => {
  const nb = (id: string, pageIds: string[]) => normalizeNotebook({ id, title: id, pageIds });
  const good = encodePage(emptyPage('p', 'GRID'));
  const bad = new Uint8Array([1, 2, 3]);

  it('opens the pages that can be read and names the rest', () => {
    const zip = buildBackup({ version: 1, folders: [], notebooks: [nb('A', ['a1', 'a2']), nb('B', ['b1']), nb('C', ['c1'])] },
      new Map([['pages/a1.inkp', good], ['pages/a2.inkp', bad], ['pages/b1.inkp', bad], ['pages/c1.inkp', good]]));
    const { library, lost } = readBackup(zip);
    expect(library.notebooks.map((n) => [n.title, n.pageIds.length])).toEqual([['A', 1], ['C', 1]]);
    expect(lost).toEqual(['«A»: страниц 1', '«B» целиком']);
  });

  it('reads the other files when one compressed entry is broken', () => {
    const library = new TextEncoder().encode(JSON.stringify({ version: 1, folders: [], notebooks: [nb('A', ['a1', 'a2'])] }));
    const noise = Uint8Array.from({ length: 4000 }, (_, i) => (i * i) % 251);
    const zip = zipSync({ 'library.json': library, 'pages/a1.inkp': good, 'pages/a2.inkp': [noise, { level: 9 }] });
    const at = new TextDecoder('latin1').decode(zip).indexOf('pages/a2.inkp') + 13;
    zip.fill(0xff, at, at + 60);
    const bundle = readBackup(zip);
    expect(bundle.library.notebooks[0]!.pageIds).toHaveLength(1);
    expect(bundle.lost).toHaveLength(1);
  });

  it('refuses a copy where nothing can be read', () => {
    const zip = buildBackup({ version: 1, folders: [], notebooks: [nb('A', ['a1'])] }, new Map([['pages/a1.inkp', bad]]));
    expect(() => readBackup(zip)).toThrow(/повреждена/);
  });
});

describe('marks between a PDF and the notes', () => {
  it('stay with their PDF when another one is opened', async () => {
    const store = new MemoryStore();
    const repo = new NotebookRepository(store);
    const nb = await repo.createNotebook('A', 'GRID');
    await repo.setSidePdf(nb.id, new Uint8Array([1]), 'Первый');
    const first = repo.notebook(nb.id)!.sidePdf!;
    await repo.addPdfLink(nb.id, link('l', nb.pageIds[0]!));
    await repo.setSidePdf(nb.id, new Uint8Array([2]), 'Второй');
    const now = repo.notebook(nb.id)!;
    expect(linkFile(now, now.pdfLinks[0]!)).toBe(first);
    expect(await repo.readAsset(first)).toEqual(new Uint8Array([1]));
    await repo.showSidePdf(nb.id, first);
    expect(repo.notebook(nb.id)!.sidePdf).toBe(first);
    expect(repo.notebook(nb.id)!.sidePdfs!.map((p) => p.name)).toEqual(['Первый', 'Второй']);
  });

  it('go away with their page and survive a backup', async () => {
    const repo = new NotebookRepository(new MemoryStore());
    const nb = await repo.createNotebook('A', 'GRID');
    const second = await repo.addPage(nb.id);
    await repo.setSidePdf(nb.id, new Uint8Array([1]), 'P');
    const file = repo.notebook(nb.id)!.sidePdf!;
    await repo.addPdfLink(nb.id, { ...link('a', nb.pageIds[0]!), file });
    await repo.addPdfLink(nb.id, { ...link('b', second.id), file });
    await repo.saveLastPlace(nb.id, { pageId: second.id, index: 1, x: 1, y: 2, scale: null });
    const copy = readBackup(await repo.exportBackup()).library.notebooks[0]!;
    expect(copy.pdfLinks.map((l) => l.file)).toEqual([copy.sidePdf, copy.sidePdf]);
    expect(copy.sidePdfs![0]!.file).toBe(copy.sidePdf);
    expect(copy.lastPlace!.pageId).toBe(copy.pageIds[1]);
    await repo.deletePage(nb.id, second.id);
    expect(repo.notebook(nb.id)!.pdfLinks.map((l) => l.id)).toEqual(['a']);
  });

  it('are kept inside the sheet', () => {
    expect(placeOnPage({ ...emptyPage('p', 'GRID'), width: 100, height: 100 }, 150, -5)).toEqual({ x: 88, y: 0 });
    expect(placeOnPage(emptyPage('p', 'GRID', true), 5000, -5)).toEqual({ x: 5000, y: -5 });
  });
});

describe('saved page pictures', () => {
  it('are removed together with the PDF and never outlive it', async () => {
    const store = new MemoryStore();
    const repo = new NotebookRepository(store);
    const nb = await repo.createPdfNotebook('A', new Uint8Array([1]), [{ width: 10, height: 10 }]);
    const { background } = await repo.loadPage(nb.pageIds[0]!);
    await repo.saveThumb(background!.pdfFile!, 0, new Uint8Array([5]));
    expect(await repo.readThumb(background!.pdfFile!, 0)).toEqual(new Uint8Array([5]));
    await repo.deleteNotebook(nb.id);
    await repo.saveThumb(background!.pdfFile!, 0, new Uint8Array([5]));
    await wait();
    expect(await store.list('')).toEqual(['library.json']);
  });
});
