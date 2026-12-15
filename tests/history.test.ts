import { describe, expect, it, vi } from 'vitest';
import { readBackup } from '../src/format/backup';
import { decodePage } from '../src/format/pageCodec';
import { failing } from '../src/history/failing';
import { applyCommand, invert } from '../src/history/commands';
import { DocumentSession, RETRY_DELAY } from '../src/history/session';
import { emptyStack, push, redo, undo, UNDO_LIMIT } from '../src/history/undoStack';
import { emptyPage } from '../src/model/library';
import { MemoryStore } from '../src/storage/fileStore';
import { NotebookRepository } from '../src/storage/repository';
import { stroke } from './helpers';

const ids = (p: { strokes: readonly { id: string }[] }) => p.strokes.map((s) => s.id);

describe('commands', () => {
  const page = { ...emptyPage('p', 'GRID'), strokes: [stroke('1'), stroke('2'), stroke('3')] };
  it('never mutates the page', () => {
    applyCommand(page, { type: 'add', strokes: [stroke('4')] });
    expect(ids(page)).toEqual(['1', '2', '3']);
  });
  it('replace keeps z-order and is reversible', () => {
    const cmd = { type: 'replace', removed: [page.strokes[1]!], added: [stroke('a'), stroke('b')] } as const;
    const next = applyCommand(page, cmd);
    expect(ids(next)).toEqual(['1', 'a', 'b', '3']);
    expect(ids(applyCommand(next, invert(cmd)))).toEqual(['1', '2', '3']);
  });
});

describe('save failures', () => {
  it('keeps the changes and retries until the storage accepts them', async () => {
    vi.useFakeTimers();
    try {
      const store = new MemoryStore();
      const repo = new NotebookRepository(store);
      const nb = await repo.createNotebook('Т', 'GRID');
      const session = await DocumentSession.open(repo, nb.id);
      const real = store.write.bind(store);
      let full = true;
      store.write = async (w) => {
        if (full) throw new Error('quota');
        return real(w);
      };
      session.commit(session.pages[0]!.id, { type: 'add', strokes: [stroke('1')] });
      await vi.advanceTimersByTimeAsync(1000);
      expect(session.saveError).not.toBeNull();
      full = false;
      await vi.advanceTimersByTimeAsync(RETRY_DELAY + 100);
      expect(session.saveError).toBeNull();
      const reopened = await DocumentSession.open(new NotebookRepository(store), nb.id);
      expect(ids(reopened.pages[0]!)).toEqual(['1']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('unsaved ink', () => {
  it('survives leaving the notebook and goes into the emergency copy', async () => {
    const store = new MemoryStore();
    const repo = new NotebookRepository(store);
    const nb = await repo.createNotebook('Т', 'GRID');
    const session = await DocumentSession.open(repo, nb.id);
    const real = store.write.bind(store);
    let full = true;
    store.write = async (w) => {
      if (full) throw new Error('quota');
      return real(w);
    };
    session.commit(session.pages[0]!.id, { type: 'add', strokes: [stroke('1')] });
    await session.flush();
    expect(failing.get()).toEqual([session]);
    expect(await DocumentSession.open(repo, nb.id)).toBe(session);
    const copy = readBackup(await repo.exportBackup(session.pages));
    const page = decodePage(copy.files.get(`pages/${copy.library.notebooks[0]!.pageIds[0]}.inkp`)!);
    expect(page.strokes).toHaveLength(1);
    full = false;
    await session.flush();
    expect(failing.get()).toEqual([]);
    expect(session.saveError).toBeNull();
  });
});

describe('undo stack', () => {
  const entry = (id: string) => ({ pageId: 'p', cmd: { type: 'add', strokes: [stroke(id)] } as const });
  it('undoes and redoes in order; a new edit clears redo', () => {
    let s = push(push(emptyStack, entry('1')), entry('2'));
    const [after, e] = undo(s);
    expect(e!.cmd).toEqual(entry('2').cmd);
    expect(redo(after)[1]).toEqual(e);
    s = push(after, entry('3'));
    expect(redo(s)[1]).toBeNull();
    expect(undo(emptyStack)[1]).toBeNull();
  });
  it('is limited', () => {
    let s = emptyStack;
    for (let i = 0; i < UNDO_LIMIT + 10; i++) s = push(s, entry(String(i)));
    expect(s.done).toHaveLength(UNDO_LIMIT);
  });
});

describe('document session', () => {
  it('saves edits and undo/redo to storage', async () => {
    const store = new MemoryStore();
    const repo = new NotebookRepository(store);
    const nb = await repo.createNotebook('Матан', 'GRID');
    const session = await DocumentSession.open(repo, nb.id);
    const pageId = session.pages[0]!.id;
    session.commit(pageId, { type: 'add', strokes: [stroke('1')] });
    session.commit(pageId, { type: 'add', strokes: [stroke('2')] });
    session.undo();
    await session.flush();
    const reopened = await DocumentSession.open(new NotebookRepository(store), nb.id);
    expect(ids(reopened.pages[0]!)).toEqual(['1']);
    session.redo();
    expect(ids(session.pages[0]!)).toEqual(['1', '2']);
    expect(session.canRedo).toBe(false);
    await session.flush();
  });
});
