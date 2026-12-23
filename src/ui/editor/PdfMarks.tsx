import { linkFile, placeOnPage } from '../../model/pdfLinks';
import { newId } from '../../model/ids';
import type { PdfLink } from '../../model/types';
import { repository } from '../../state/services';
import { useStore, useSubscribe } from '../hooks';
import type { EditorContext } from './context';
import { docUi, openPdfAt, report } from './docUi';
import { useViewport } from './useViewport';

export function PdfMarks({ session, engine }: EditorContext) {
  useSubscribe(repository);
  const { linking, activeLink } = useStore(docUi);
  const notebook = session.notebook;
  const links = notebook.pdfLinks.filter((l) => !l.card && linkFile(notebook, l));
  useViewport(links.length > 0 ? engine : null);
  if (!engine) return null;

  const place = (e: MouseEvent) => {
    if (typeof linking !== 'object' || !linking) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const at = engine.pagePoint(e.clientX - rect.left, e.clientY - rect.top);
    const page = at && session.pages.find((p) => p.id === at.pageId);
    if (!at || !page) return;
    const link: PdfLink = { id: newId(), pageId: at.pageId, ...placeOnPage(page, at.x, at.y), ...linking };
    docUi.set((s) => ({ ...s, linking: null, activeLink: link.id }));
    repository.addPdfLink(notebook.id, link).catch(report('Не удалось сохранить отметку'));
  };
  const { width, height } = engine.size;

  return (
    <div class="canvas-host pdf-marks">
      {links.map((l) => {
        const origin = engine.pageOrigin(l.pageId);
        if (!origin) return null;
        const x = origin.x + l.x * origin.scale;
        const y = origin.y + l.y * origin.scale;
        if (x < -120 || y < -40 || x > width || y > height) return null;
        const active = activeLink === l.id;
        return (
          <span key={l.id} class={`pdf-mark${active ? ' active' : ''}`} style={{ transform: `translate(${x}px, ${y}px)` }}>
            <button title={`Открыть PDF, страница ${l.pdfPage + 1}`} onClick={() => openPdfAt(notebook, l)}>PDF {l.pdfPage + 1}</button>
            {active && <button aria-label="Удалить отметку" onClick={() => removeMark(notebook.id, l.id)}>✕</button>}
          </span>
        );
      })}
      {typeof linking === 'object' && linking && <div class="mark-target" onClick={place} />}
    </div>
  );
}

export function removeMark(notebookId: string, linkId: string): void {
  if (!window.confirm('Удалить отметку?')) return;
  docUi.set((s) => ({ ...s, activeLink: null }));
  repository.deletePdfLink(notebookId, linkId).catch(report('Не удалось удалить отметку'));
}
