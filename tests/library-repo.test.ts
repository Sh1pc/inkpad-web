import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/storage/fileStore';
import { NotebookRepository } from '../src/storage/repository';

const setup = () => {
  const store = new MemoryStore();
  let t = 1000;
  const repo = new NotebookRepository(store, undefined, () => (t += 10));
  return { store, repo };
};

describe('library operations in the repository', () => {
  it('creates folders, moves notebooks into them and pins', async () => {
    const { repo } = setup();
    const folder = await repo.createFolder('Физика');
    const a = await repo.createNotebook('Механика', 'LINED');
    const b = await repo.createNotebook('Оптика', 'DOTS');
    await repo.moveToFolder([a.id, b.id], folder.id);
    await repo.setPinned([b.id], true);
    expect(repo.notebook(a.id)!.folderId).toBe(folder.id);
    expect(repo.notebook(b.id)!.pinned).toBe(true);
    expect(repo.notebook(a.id)!.pinned).toBe(false);
  });

  it('renames folders and deleting a folder keeps its notebooks', async () => {
    const { repo } = setup();
    const folder = await repo.createFolder('Старая');
    const nb = await repo.createNotebook('Тетрадь', 'GRID');
    await repo.moveToFolder([nb.id], folder.id);
    await repo.renameFolder(folder.id, 'Новая');
    expect(repo.library.folders[0]!.name).toBe('Новая');
    await repo.deleteFolder(folder.id);
    expect(repo.library.folders).toHaveLength(0);
    expect(repo.notebook(nb.id)!.folderId).toBeNull();
  });

  it('deletes several notebooks with all their page files', async () => {
    const { repo, store } = setup();
    const a = await repo.createNotebook('A', 'BLANK');
    await repo.addPage(a.id);
    const b = await repo.createNotebook('B', 'BLANK');
    expect((await store.list('pages/')).length).toBe(3);
    await repo.deleteNotebooks([a.id, b.id]);
    expect(repo.library.notebooks).toHaveLength(0);
    expect(await store.list('pages/')).toEqual([]);
  });

  it('deletes and reorders pages but never leaves a notebook without pages', async () => {
    const { repo, store } = setup();
    const nb = await repo.createNotebook('Тетрадь', 'LINED');
    const second = await repo.addPage(nb.id);
    const third = await repo.addPage(nb.id);
    await repo.movePage(nb.id, 2, 0);
    expect(repo.notebook(nb.id)!.pageIds).toEqual([third.id, nb.pageIds[0], second.id]);

    await repo.deletePage(nb.id, second.id);
    expect(repo.notebook(nb.id)!.pageIds).toEqual([third.id, nb.pageIds[0]]);
    expect(await store.read(`pages/${second.id}.inkp`)).toBeNull();

    await repo.deletePage(nb.id, nb.pageIds[0]!);
    await expect(repo.deletePage(nb.id, third.id)).rejects.toThrow('последнюю страницу');
    expect(repo.notebook(nb.id)!.pageIds).toEqual([third.id]);
  });
});
