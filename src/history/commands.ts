/** Reversible changes to a page's strokes. Port of EditCommand.kt. */
import type { Page, Stroke } from '../model/types';

export type EditCommand =
  | { readonly type: 'add'; readonly strokes: readonly Stroke[] }
  | { readonly type: 'remove'; readonly strokes: readonly Stroke[] }
  | { readonly type: 'replace'; readonly removed: readonly Stroke[]; readonly added: readonly Stroke[] };

export function applyCommand(page: Page, cmd: EditCommand): Page {
  switch (cmd.type) {
    case 'add':
      return { ...page, strokes: [...page.strokes, ...cmd.strokes] };
    case 'remove': {
      const ids = new Set(cmd.strokes.map((s) => s.id));
      return { ...page, strokes: page.strokes.filter((s) => !ids.has(s.id)) };
    }
    case 'replace': {
      const ids = new Set(cmd.removed.map((s) => s.id));
      const found = page.strokes.findIndex((s) => ids.has(s.id));
      const at = found < 0 ? page.strokes.length : found;
      const keep = (s: Stroke) => !ids.has(s.id);
      return { ...page, strokes: [...page.strokes.slice(0, at), ...cmd.added, ...page.strokes.slice(at).filter(keep)] };
    }
  }
}

export function invert(cmd: EditCommand): EditCommand {
  switch (cmd.type) {
    case 'add':
      return { type: 'remove', strokes: cmd.strokes };
    case 'remove':
      return { type: 'add', strokes: cmd.strokes };
    case 'replace':
      return { type: 'replace', removed: cmd.added, added: cmd.removed };
  }
}
