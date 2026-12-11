import { describe, expect, it } from 'vitest';
import {
  addFolder, deleteFolder, emptyLibrary, folderPath, moveNotebooks, normalizeNotebook, removeNotebooks, renameFolder,
  reorder, setPinned, subfolders, visibleNotebooks,
} from '../src/model/library';
import type { LibraryIndex, Notebook } from '../src/model/types';
import { clampWheelCenter, wheelSectorAt } from '../src/model/wheel';

const nb = (id: string, extra: Partial<Notebook> = {}): Notebook =>
  normalizeNotebook({ id, pageIds: [`${id}-p`], title: `Тетрадь ${id}`, updatedAt: 0, ...extra });

const lib = (): LibraryIndex => ({
  version: 1,
  folders: [
    { id: 'f1', name: 'Физика', parentId: null },
    { id: 'f2', name: 'Опыты', parentId: 'f1' },
    { id: 'f3', name: 'Алгебра', parentId: null },
  ],
  notebooks: [
    nb('a', { folderId: 'f1', updatedAt: 1 }),
    nb('b', { folderId: null, updatedAt: 5 }),
    nb('c', { folderId: null, updatedAt: 9, pinned: true }),
    nb('d', { folderId: 'f2', title: 'Маятник', updatedAt: 3 }),
  ],
});

describe('visibleNotebooks', () => {
  it('shows the current folder, pinned first, then most recent', () => {
    expect(visibleNotebooks(lib(), null, '').map((n) => n.id)).toEqual(['c', 'b']);
    expect(visibleNotebooks(lib(), 'f1', '').map((n) => n.id)).toEqual(['a']);
  });

  it('searches all folders by title, ignoring case and spaces around the query', () => {
    expect(visibleNotebooks(lib(), 'f1', '  МАЯТНИК ').map((n) => n.id)).toEqual(['d']);
    expect(visibleNotebooks(lib(), null, 'тетрадь').map((n) => n.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('folders', () => {
  it('lists subfolders sorted by name and builds breadcrumbs', () => {
    expect(subfolders(lib(), null).map((f) => f.name)).toEqual(['Алгебра', 'Физика']);
    expect(folderPath(lib(), 'f2').map((f) => f.name)).toEqual(['Физика', 'Опыты']);
    expect(folderPath(lib(), null)).toEqual([]);
  });

  it('breadcrumbs stop on a cycle instead of looping', () => {
    const cyclic: LibraryIndex = { ...lib(), folders: [{ id: 'x', name: 'X', parentId: 'y' }, { id: 'y', name: 'Y', parentId: 'x' }] };
    expect(folderPath(cyclic, 'x').map((f) => f.id)).toEqual(['y', 'x']);
  });

  it('adds and renames without touching other folders', () => {
    const withNew = addFolder(lib(), { id: 'f4', name: 'Химия', parentId: null });
    expect(withNew.folders).toHaveLength(4);
    expect(renameFolder(withNew, 'f4', 'Биология').folders.find((f) => f.id === 'f4')?.name).toBe('Биология');
    expect(withNew.folders.find((f) => f.id === 'f4')?.name).toBe('Химия');
  });

  it('deleting a folder moves its notebooks and subfolders up one level', () => {
    const after = deleteFolder(lib(), 'f1');
    expect(after.folders.map((f) => f.id)).toEqual(['f2', 'f3']);
    expect(after.folders.find((f) => f.id === 'f2')?.parentId).toBeNull();
    expect(after.notebooks.find((n) => n.id === 'a')?.folderId).toBeNull();
    expect(after.notebooks.find((n) => n.id === 'd')?.folderId).toBe('f2');
  });
});

describe('bulk notebook operations', () => {
  it('moves, pins and removes only the selected notebooks, without mutating the input', () => {
    const original = lib();
    const ids = new Set(['a', 'b']);
    const moved = moveNotebooks(original, ids, 'f3');
    expect(moved.notebooks.filter((n) => n.folderId === 'f3').map((n) => n.id)).toEqual(['a', 'b']);
    expect(original.notebooks.find((n) => n.id === 'a')?.folderId).toBe('f1');

    expect(setPinned(original, new Set(['a']), true).notebooks.find((n) => n.id === 'a')?.pinned).toBe(true);
    expect(removeNotebooks(original, ids).notebooks.map((n) => n.id)).toEqual(['c', 'd']);
    expect(original.notebooks).toHaveLength(4);
  });

  it('keeps an empty library empty', () => {
    expect(removeNotebooks(emptyLibrary(), new Set(['x'])).notebooks).toEqual([]);
  });
});

describe('reorder', () => {
  it('moves an item and leaves out-of-range moves alone', () => {
    expect(reorder(['p1', 'p2', 'p3'], 0, 2)).toEqual(['p2', 'p3', 'p1']);
    expect(reorder(['p1', 'p2', 'p3'], 2, 0)).toEqual(['p3', 'p1', 'p2']);
    expect(reorder(['p1', 'p2'], 0, 5)).toEqual(['p1', 'p2']);
    expect(reorder(['p1', 'p2'], 1, 1)).toEqual(['p1', 'p2']);
  });
});

describe('wheelSectorAt', () => {
  const at = (deg: number, r = 100) => wheelSectorAt(r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180), 6);

  it('numbers six sectors clockwise from the top', () => {
    expect(at(0)).toBe(0);
    expect(at(60)).toBe(1);
    expect(at(120)).toBe(2);
    expect(at(180)).toBe(3);
    expect(at(300)).toBe(5);
    expect(at(-10)).toBe(0);
    expect(at(-40)).toBe(5);
    expect(at(10)).toBe(0);
  });

  it('returns -1 in the centre (cancel) and outside the ring', () => {
    expect(wheelSectorAt(0, 0, 6)).toBe(-1);
    expect(wheelSectorAt(10, 10, 6)).toBe(-1);
    expect(wheelSectorAt(0, -200, 6)).toBe(-1);
    expect(wheelSectorAt(0, -100, 0)).toBe(-1);
  });
});

describe('clampWheelCenter', () => {
  it('keeps the hold point when the ring fits', () => {
    expect(clampWheelCenter(500, 400, 1024, 768, 158)).toEqual([500, 400]);
  });

  it('pushes the ring inside the viewport near the edges', () => {
    expect(clampWheelCenter(10, 10, 1024, 768, 158)).toEqual([158, 158]);
    expect(clampWheelCenter(1020, 760, 1024, 768, 158)).toEqual([866, 610]);
  });

  it('centres when the viewport is smaller than the ring', () => {
    expect(clampWheelCenter(10, 10, 200, 200, 158)).toEqual([100, 100]);
  });
});
