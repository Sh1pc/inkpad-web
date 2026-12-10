/** The lasso selection and the stroke clipboard (not saved). */
import { createStore } from '../state/store';
import type { Stroke } from '../model/types';

export interface SelectionState {
  readonly selection: { readonly pageId: string; readonly ids: ReadonlySet<string> } | null;
  readonly clipboard: readonly Stroke[];
}

export const selectionStore = createStore<SelectionState>({ selection: null, clipboard: [] });

export function select(pageId: string, strokes: readonly Stroke[]): void {
  const selection = strokes.length ? { pageId, ids: new Set(strokes.map((s) => s.id)) } : null;
  selectionStore.set((s) => (s.selection === selection ? s : { ...s, selection }));
}

export const clearSelection = (): void => select('', []);

export const copyToClipboard = (clipboard: readonly Stroke[]): void => selectionStore.set((s) => ({ ...s, clipboard }));
