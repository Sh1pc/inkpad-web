/** A PDF beside the notes. Port of editor/ui/PdfPane.kt. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { PdfLink } from '../../model/types';
import { clampSplit, paneSide } from './pdfLayout';
import { release } from '../../engine/tileCache';
import { readPdfFile } from '../../pdf/importPdf';
import { openPdf, pdfSizes, renderPdfPage, type PDFDocumentProxy } from '../../pdf/pdfjs';
import { prefs, repository } from '../../state/services';
import { useMedia, useStore, useSubscribe } from '../hooks';
import type { EditorContext } from './context';
import { docUi, report } from './docUi';
import { removeMark } from './PdfMarks';
import { linkFile, sidePdfList } from '../../model/pdfLinks';

const ZOOMS = [1, 1.5, 2, 3];

export function PdfPane(props: EditorContext) {
  const { pdfFor } = useStore(docUi);
  useEffect(() => () => docUi.set((s) => ({ ...s, pdfFor: null, linking: null, activeLink: null, jump: null })), []);
  return pdfFor === props.session.notebookId ? <Pane {...props} /> : null;
}

/** The canvas gets narrower or moves: fit the page again without losing the place. */
function useRefit({ session, engine }: EditorContext, side: string) {
  useEffect(() => {
    const refit = () => {
      if (!engine || session.notebook.infinite) return;
      const page = engine.currentPage();
      // two frames: the engine learns its new size first
      requestAnimationFrame(() => requestAnimationFrame(() => {
        engine.resetView();
        engine.scrollToPage(page);
      }));
    };
    refit();
    return refit;
  }, [engine, side]);
}

function Pane(props: EditorContext) {
  useSubscribe(repository);
  const p = useStore(prefs);
  const portrait = useMedia('(orientation: portrait)');
  const pdfSide = paneSide(portrait, p);
  const split = portrait ? p.pdfSplitPortrait : p.pdfSplit;
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const pane = useRef<HTMLElement>(null);
  const id = props.session.notebookId;
  const notebook = repository.notebook(id);
  const file = notebook?.sidePdf ?? null;
  const files = notebook ? sidePdfList(notebook) : [];
  const { linking } = useStore(docUi);
  useRefit(props, pdfSide);
  // the editor reads the size from CSS variables so the canvas and the bars make room
  useLayoutEffect(() => {
    const editor = pane.current?.closest<HTMLElement>('.editor');
    editor?.style.setProperty('--pdf-share', String(split));
    return () => void editor?.style.removeProperty('--pdf-share');
  }, [split]);

  const pick = async (picked: File | undefined) => {
    if (!picked) return;
    setError(null);
    try {
      const { bytes } = await readPdfFile(picked);
      await repository.setSidePdf(id, bytes, picked.name.replace(/\.pdf$/i, '').slice(0, 120));
    } catch (e) {
      console.error('Side PDF failed', e);
      setError(e instanceof Error ? e.message : 'Не удалось открыть этот PDF');
    }
  };
  const step = (d: number) => setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(z) + d))]!);
  const openButton = (
    <button class="pane-button" onClick={() => input.current?.click()}>{file ? 'Другой PDF' : 'Выбрать PDF'}</button>
  );

  return (
    <section ref={pane} class={`pdf-pane ${pdfSide}`} aria-label="PDF">
      <header>
        {openButton}
        {files.length > 1 && (
          <select class="pane-select" aria-label="Показать PDF" value={file ?? ''}
            onChange={(e) => repository.showSidePdf(id, e.currentTarget.value).catch(report('Не удалось открыть этот PDF'))}>
            {files.map((f, i) => <option key={f.file} value={f.file}>{f.name || `PDF ${i + 1}`}</option>)}
          </select>
        )}
        <span class="spacer" />
        {file && (
          <>
            <button class={`pane-button${linking ? ' selected' : ''}`} aria-pressed={!!linking}
              onClick={() => docUi.set((s) => ({ ...s, linking: s.linking ? null : 'pdf', activeLink: null }))}>
              {linking ? 'Отмена' : 'Отметить место'}
            </button>
            <button class="pane-button" aria-label="Уменьшить PDF" disabled={zoom === ZOOMS[0]} onClick={() => step(-1)}>−</button>
            <button class="pane-button" aria-label="Увеличить PDF" disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => step(1)}>+</button>
          </>
        )}
        <button class="pane-button" onClick={() => prefs.set((q) => (portrait
          ? { ...q, pdfSidePortrait: q.pdfSidePortrait === 'top' ? 'bottom' : 'top' }
          : { ...q, pdfSide: q.pdfSide === 'left' ? 'right' : 'left' }))}>
          {{ left: 'Вправо →', right: '← Влево', top: 'Вниз ↓', bottom: 'Вверх ↑' }[pdfSide]}
        </button>
        <button class="pane-button" onClick={() => docUi.set((s) => ({ ...s, pdfFor: null, linking: null, jump: null }))}>Закрыть</button>
      </header>
      {error && <p class="doc-note error">{error}</p>}
      {linking && <p class="mark-hint" role="status">{linking === 'pdf' ? '1. Коснитесь места в PDF' : '2. Теперь коснитесь места в конспекте'}</p>}
      {file ? <PdfPages key={file} file={file} zoom={zoom} session={props.session} engine={props.engine} /> : <p class="pane-empty">PDF не выбран</p>}
      <Divider side={pdfSide} portrait={portrait} split={split} pane={pane} />
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden
        onChange={(e) => {
          void pick(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }} />
    </section>
  );
}

/** Draggable border between the PDF and the notes; the touch target is 44 px wide. */
function Divider({ side, portrait, split, pane }: { side: string; portrait: boolean; split: number; pane: { current: HTMLElement | null } }) {
  const vertical = side === 'top' || side === 'bottom';
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const editor = pane.current!.closest<HTMLElement>('.editor')!.getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      const total = vertical ? editor.height : editor.width;
      const pos = vertical ? ev.clientY - editor.top : ev.clientX - editor.left;
      const fromStart = side === 'left' || side === 'top';
      const share = clampSplit((fromStart ? pos : total - pos) / total);
      prefs.set((p) => (portrait ? { ...p, pdfSplitPortrait: share } : { ...p, pdfSplit: share }));
    };
    const end = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };
  return <div class={`pdf-divider ${side}`} role="separator" aria-orientation={vertical ? 'horizontal' : 'vertical'} aria-valuenow={Math.round(split * 100)} onPointerDown={onDown} />;
}

interface Loaded {
  readonly doc: PDFDocumentProxy;
  /** height / width of every page */
  readonly ratios: readonly number[];
}

function PdfPages({ file, zoom, session, engine }: { file: string; zoom: number } & Pick<EditorContext, 'session' | 'engine'>) {
  const { linking, activeLink, jump } = useStore(docUi);
  const scroll = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let doc: PDFDocumentProxy | null = null;
    const load = async () => {
      const bytes = await repository.readAsset(file);
      if (!bytes) throw new Error('Файл PDF не найден');
      doc = await openPdf(bytes);
      const ratios = (await pdfSizes(doc)).map((s) => s.height / s.width);
      if (alive) setLoaded({ doc, ratios });
      else void doc.destroy();
    };
    load().catch((e: unknown) => {
      console.error('Side PDF failed', e);
      if (alive) setFailed(true);
    });
    return () => {
      alive = false;
      void doc?.destroy();
    };
  }, [file]);

  useEffect(() => {
    const el = scroll.current;
    if (!loaded || !el || jump?.file !== file) return;
    const sheet = el.querySelectorAll<HTMLElement>('.pdf-sheet')[jump.pdfPage];
    if (sheet) el.scrollTop += sheet.getBoundingClientRect().top - el.getBoundingClientRect().top + sheet.offsetHeight * jump.pdfY - el.clientHeight / 3;
    docUi.set((s) => ({ ...s, jump: null }));
  }, [jump, loaded, file]);

  if (failed) return <p class="pane-empty">Не удалось открыть этот PDF</p>;
  if (!loaded) return <p class="pane-empty">Открываю…</p>;
  const notebook = session.notebook;
  const links = notebook.pdfLinks.filter((l) => !l.card && linkFile(notebook, l) === file);
  const spot = typeof linking === 'object' && linking?.file === file ? linking : null;
  const pick = (pdfPage: number) => (e: MouseEvent) => {
    if (!linking) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const pdfY = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    docUi.set((s) => ({ ...s, linking: { pdfPage, pdfY, file } }));
  };
  const follow = (link: PdfLink) => (e: MouseEvent) => {
    if (linking) return;
    e.stopPropagation();
    docUi.set((s) => ({ ...s, activeLink: link.id }));
    engine?.showPoint(link.pageId, link.x, link.y);
  };
  return (
    <div class={`pdf-scroll${linking === 'pdf' ? ' linking' : ''}`} ref={scroll}>
      <div class="pdf-sheets" style={{ width: `${zoom * 100}%` }}>
        {loaded.ratios.map((ratio, i) => (
          <Sheet key={i} doc={loaded.doc} index={i} ratio={ratio} onClick={pick(i)}>
            {links.filter((l) => l.pdfPage === i).map((l) => (
              <span key={l.id} class={`sheet-mark${activeLink === l.id ? ' active' : ''}`} style={{ top: `${l.pdfY * 100}%` }}>
                <button title="Показать в конспекте" onClick={follow(l)}>В конспект</button>
                {activeLink === l.id && <button aria-label="Удалить отметку" onClick={() => removeMark(notebook.id, l.id)}>✕</button>}
              </span>
            ))}
            {spot?.pdfPage === i && <span class="sheet-spot" style={{ top: `${spot.pdfY * 100}%` }} />}
          </Sheet>
        ))}
      </div>
    </div>
  );
}

/** Rendered only near the screen, and rendered again when it comes back. */
function Sheet({ doc, index, ratio, onClick, children }: { doc: PDFDocumentProxy; index: number; ratio: number; onClick(e: MouseEvent): void; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = box.current!;
    const visible = new IntersectionObserver(([e]) => setNear(e!.isIntersecting), { root: el.closest('.pdf-scroll'), rootMargin: '100% 0px' });
    let timer: ReturnType<typeof setTimeout> | null = null;
    const size = new ResizeObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setWidth(el.clientWidth), holder.current?.firstChild ? 150 : 0);
    });
    visible.observe(el);
    size.observe(el);
    return () => {
      visible.disconnect();
      size.disconnect();
      if (timer) clearTimeout(timer);
      drop(holder.current);
    };
  }, []);

  useEffect(() => {
    if (!near) return drop(holder.current);
    if (!width) return;
    let alive = true;
    const pixels = Math.min(2400, width * Math.min(2, window.devicePixelRatio || 1));
    renderPdfPage(doc, index, pixels).then(
      (canvas) => {
        if (!alive) return release(canvas);
        drop(holder.current);
        holder.current?.append(canvas);
      },
      (e: unknown) => alive && console.error('PDF page failed', e),
    );
    return () => void (alive = false);
  }, [near, width]);

  return (
    <div class="pdf-sheet" ref={box} style={{ aspectRatio: `1 / ${ratio}` }} onClick={onClick}>
      <div ref={holder} />
      <small>{index + 1}</small>
      {children}
    </div>
  );
}

function drop(holder: HTMLElement | null): void {
  holder?.querySelectorAll('canvas').forEach((c) => {
    release(c);
    c.remove();
  });
}
