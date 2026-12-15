import { describe, expect, it } from 'vitest';
import { PageImages, type Picture } from '../src/pdf/pageImages';
import { pdfPageSize } from '../src/pdf/pageSize';
import { MemoryStore } from '../src/storage/fileStore';
import { NotebookRepository } from '../src/storage/repository';
import type { BackgroundRef } from '../src/model/types';

const ref = (i: number): BackgroundRef => ({ pdfFile: 'a.pdf', pdfPageIndex: i, imageFile: null });
const tick = () => new Promise((r) => setTimeout(r, 0));

function fake(limit: number) {
  const rendered: string[] = [];
  const closed: string[] = [];
  const images = new PageImages(
    async (r, width): Promise<Picture> => {
      const name = `${r.pdfPageIndex}@${width}`;
      rendered.push(name);
      return { width, height: width, close: () => closed.push(name) } as unknown as Picture;
    },
    { limitBytes: limit },
  );
  return { images, rendered, closed };
}

describe('page background cache', () => {
  it('loads in the background and announces the picture', async () => {
    const { images, rendered } = fake(1e9);
    const loaded: number[] = [];
    images.subscribe((r) => loaded.push(r.pdfPageIndex!));
    expect(images.get(ref(0), 100)).toBeNull();
    await tick();
    expect(images.get(ref(0), 100)).not.toBeNull();
    expect(loaded).toEqual([0]);
    expect(rendered).toEqual(['0@100']);
  });

  it('shows the old picture while a sharper one is rendered', async () => {
    const { images, rendered, closed } = fake(1e9);
    images.get(ref(0), 100);
    await tick();
    expect(images.get(ref(0), 200)!.width).toBe(100);
    await tick();
    expect(images.get(ref(0), 200)!.width).toBe(200);
    expect(rendered).toEqual(['0@100', '0@200']);
    expect(closed).toEqual(['0@100']);
  });

  it('evicts old pages but never a visible one', async () => {
    const { images, closed } = fake(100 * 100 * 4 * 2);
    images.keepVisible([ref(0)]);
    for (const i of [0, 1, 2]) {
      images.get(ref(i), 100);
      await tick();
    }
    expect(closed).toEqual(['1@100']);
    expect(images.get(ref(0), 100)).not.toBeNull();
  });

  it('draws every page left on screen after a fast scroll', async () => {
    const { images, rendered } = fake(1e9);
    // the engine names the visible pages, then paints; the next frames scroll on without waiting
    for (let i = 0; i < 40; i++) {
      images.keepVisible([ref(i)]);
      images.get(ref(i), 100);
    }
    // scroll back to pages whose requests were dropped: their tiles are cached, so no get() is called
    images.keepVisible([ref(3), ref(4)]);
    for (let i = 0; i < 40; i++) await tick();
    expect(rendered).toContain('3@100');
    expect(rendered).toContain('4@100');
    // on-screen pages come first (page 0 was already being rendered)
    expect(rendered.slice(1, 3).sort()).toEqual(['3@100', '4@100']);
  });

  it('never drops requests for visible pages, however many', async () => {
    const { images, rendered } = fake(1e9);
    const refs = Array.from({ length: 20 }, (_, i) => ref(i));
    images.keepVisible(refs);
    refs.forEach((r) => images.get(r, 100));
    for (let i = 0; i < 40; i++) await tick();
    expect(rendered).toHaveLength(20);
  });

  it('retries after a failed render', async () => {
    let calls = 0;
    const images = new PageImages(async () => {
      if (++calls === 1) throw new Error('boom');
      return { width: 10, height: 10, close() {} } as unknown as Picture;
    }, { onError: () => undefined });
    images.get(ref(0), 10);
    await tick();
    images.get(ref(0), 10);
    await tick();
    expect(images.get(ref(0), 10)).not.toBeNull();
  });
});

describe('pdf import', () => {
  it('keeps the page width and the PDF proportions', () => {
    expect(pdfPageSize(612, 792)).toEqual({ width: 1240, height: (1240 * 792) / 612 });
  });

  it('creates one page per PDF page and stores the file once', async () => {
    const repo = new NotebookRepository(new MemoryStore());
    const nb = await repo.createPdfNotebook('Лекция', new Uint8Array([1, 2]), [pdfPageSize(1, 2), pdfPageSize(2, 1)]);
    expect(nb.pageIds).toHaveLength(2);
    const second = await repo.loadPage(nb.pageIds[1]!);
    expect(second.height).toBe(620);
    expect(second.background!.pdfPageIndex).toBe(1);
    expect([...(await repo.readAsset(second.background!.pdfFile!))!]).toEqual([1, 2]);
  });

  it('remembers the PDF opened beside a notebook', async () => {
    const repo = new NotebookRepository(new MemoryStore());
    const nb = await repo.createNotebook('X', 'GRID');
    await repo.setSidePdf(nb.id, new Uint8Array([7]));
    expect([...(await repo.readAsset(repo.notebook(nb.id)!.sidePdf!))!]).toEqual([7]);
  });
});
