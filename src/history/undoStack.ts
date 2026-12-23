/** Immutable undo/redo history for one notebook session. */
import type { Stroke } from '../model/types';
import type { EditCommand } from './commands';

export interface HistoryEntry {
  readonly pageId: string;
  readonly cmd: EditCommand;
  readonly before?: readonly Stroke[];
}

export interface UndoStack {
  readonly done: readonly HistoryEntry[];
  readonly undone: readonly HistoryEntry[];
}

export const UNDO_LIMIT = 200;
export const emptyStack: UndoStack = { done: [], undone: [] };

export const push = (s: UndoStack, e: HistoryEntry): UndoStack => ({ done: [...s.done, e].slice(-UNDO_LIMIT), undone: [] });

export const forgetPage = (s: UndoStack, pageId: string): UndoStack => ({
  done: s.done.filter((e) => e.pageId !== pageId),
  undone: s.undone.filter((e) => e.pageId !== pageId),
});

/** Returns the new stack and the entry to revert (apply `invert(entry.cmd)`). */
export function undo(s: UndoStack): [UndoStack, HistoryEntry | null] {
  const e = s.done[s.done.length - 1];
  if (!e) return [s, null];
  return [{ done: s.done.slice(0, -1), undone: [...s.undone, e] }, e];
}

/** Returns the new stack and the entry to apply again. */
export function redo(s: UndoStack): [UndoStack, HistoryEntry | null] {
  const e = s.undone[s.undone.length - 1];
  if (!e) return [s, null];
  return [{ done: [...s.done, e], undone: s.undone.slice(0, -1) }, e];
}
