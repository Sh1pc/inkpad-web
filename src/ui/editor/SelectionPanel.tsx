/** Frame and menu of the lasso selection. */
import { useEffect, useState } from 'preact/hooks';
import { inflate } from '../../ink/geometry';
import { cssRgb, PEN_PALETTE } from '../../model/color';
import type { Stroke } from '../../model/types';
import { toolSettings } from '../../state/services';
import { cloneStrokes, FRAME_PAD, recolorStrokes, selectionBounds } from '../../tools/lassoGeometry';
import { clearSelection, copyToClipboard, select, selectionStore } from '../../tools/selectionStore';
import { useStore } from '../hooks';
import type { EditorContext } from './context';
import { useViewport } from './useViewport';

const COPY_OFFSET = 24;
const MENU_HALF_WIDTH = 190;

export function SelectionPanel({ session, engine }: EditorContext) {
  const { selection, clipboard } = useStore(selectionStore);
  const { tool } = useStore(toolSettings);
  const [palette, setPalette] = useState(false);
  useViewport(engine);

  useEffect(() => {
    if (tool !== 'LASSO') clearSelection();
  }, [tool]);
  useEffect(() => clearSelection, [session]);
  useEffect(() => setPalette(false), [selection]);

  if (tool !== 'LASSO' || !engine) return null;

  const paste = () => {
    const at = engine.screenCenter();
    const bounds = selectionBounds(clipboard);
    if (!at || !bounds) return;
    const pasted = cloneStrokes(clipboard, at.x - (bounds.left + bounds.right) / 2, at.y - (bounds.top + bounds.bottom) / 2);
    session.commit(at.pageId, { type: 'add', strokes: pasted });
    select(at.pageId, pasted);
  };

  const page = session.pages.find((p) => p.id === selection?.pageId);
  const picked: Stroke[] = page?.strokes.filter((s) => selection!.ids.has(s.id)) ?? [];
  const bounds = selectionBounds(picked);
  const origin = page && engine.pageOrigin(page.id);

  if (!page || !bounds || !origin) {
    if (!clipboard.length) return null;
    return (
      <div class="selection-menu paste-only glass">
        <button onClick={paste}>Вставить</button>
      </div>
    );
  }

  const r = inflate(bounds, FRAME_PAD / origin.scale);
  const left = origin.x + r.left * origin.scale;
  const top = origin.y + r.top * origin.scale;
  const width = (r.right - r.left) * origin.scale;
  const height = (r.bottom - r.top) * origin.scale;
  const view = engine.size;
  const menuX = Math.min(view.width - MENU_HALF_WIDTH, Math.max(MENU_HALF_WIDTH, left + width / 2));
  // above the selection; below it when there is no room under the toolbar
  const menuY = top > 130 ? top - 56 : Math.min(view.height - 64, top + height + 24);

  const remove = () => {
    session.commit(page.id, { type: 'remove', strokes: picked });
    clearSelection();
  };
  const duplicate = () => {
    const copies = cloneStrokes(picked, COPY_OFFSET, COPY_OFFSET);
    session.commit(page.id, { type: 'add', strokes: copies });
    select(page.id, copies);
  };
  const recolor = (color: number) => {
    session.commit(page.id, { type: 'replace', removed: picked, added: recolorStrokes(picked, color) });
    setPalette(false);
  };

  return (
    <>
      <div class="selection-frame" style={{ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }}>
        <span />
      </div>
      <div class="selection-menu glass" style={{ left: `${menuX}px`, top: `${menuY}px` }}>
        {palette ? (
          <>
            {PEN_PALETTE.map((c) => (
              <button key={c} class="swatch" style={{ background: cssRgb(c) }} aria-label={`Цвет ${cssRgb(c)}`} onClick={() => recolor(c)} />
            ))}
            <button onClick={() => setPalette(false)}>✕</button>
          </>
        ) : (
          <>
            <button class="danger" onClick={remove}>Удалить</button>
            <button onClick={duplicate}>Дублировать</button>
            <button onClick={() => copyToClipboard(picked)}>Копировать</button>
            {clipboard.length > 0 && <button onClick={paste}>Вставить</button>}
            <button onClick={() => setPalette(true)}>Цвет</button>
          </>
        )}
      </div>
    </>
  );
}
