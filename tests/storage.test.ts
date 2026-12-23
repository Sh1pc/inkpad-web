import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/storage/fileStore';
import { IdbStore } from '../src/storage/idbStore';
import { NotebookRepository } from '../src/storage/repository';

describe('IndexedDB store', () => {
  it('writes atomically, lists by prefix and deletes', async () => {
    const s = new IdbStore('t1');
    await s.write([{ path: 'pages/a', data: new Uint8Array([1]) }, { path: 'library.json', data: new Uint8Array([2]) }]);
    expect(await s.list('pages/')).toEqual(['pages/a']);
    expect([...(await s.read('pages/a'))!]).toEqual([1]);
    await s.write([{ path: 'pages/a', data: null }]);
    expect(await s.read('pages/a')).toBeNull();
  });
});

describe('repository', () => {
  it('creates, adds pages, backs up, restores and deletes', async () => {
    const repo = new NotebookRepository(new IdbStore('t2'));
    const nb = await repo.createNotebook('Алгебра', 'DOTS');
    const inf = await repo.createNotebook('Доска', 'GRID', true);
    await repo.addPage(nb.id);
    expect(repo.notebook(nb.id)!.pageIds).toHaveLength(2);
    expect((await repo.loadPage(inf.pageIds[0]!)).width).toBe(0);

    const other = new NotebookRepository(new MemoryStore());
    expect((await other.importBackup(await repo.exportBackup())).notebooks).toBe(2);
    expect(other.library.notebooks.map((n) => n.title)).toEqual(['Алгебра', 'Доска']);

    await repo.deleteNotebook(nb.id);
    expect(repo.library.notebooks).toHaveLength(1);
    await expect(repo.loadPage(nb.pageIds[0]!)).rejects.toThrow();
  });

  it('recovers pages when the index is corrupt', async () => {
    const store = new MemoryStore();
    const repo = new NotebookRepository(store);
    await repo.createNotebook('X', 'GRID');
    await store.write([{ path: 'library.json', data: new TextEncoder().encode('{broken') }]);
    const again = new NotebookRepository(store);
    await again.load();
    expect(again.library.notebooks[0]!.title).toBe('Восстановленные страницы');
  });
});
