/** A PDF beside the notes. Port of editor/ui/PdfPane.kt. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { clampSplit, paneSide } from './pdfLayout';
import { currentPage } from '../../export/region';
import { release } from '../../engine/tileCache';
import { readPdfFile } from '../../pdf/importPdf';
import { openPdf, pdfSizes, renderPdfPage, type PDFDocumentProxy } from '../../pdf/pdfjs';
import { prefs, repository } from '../../state/services';
import { useStore, useSubscribe } from '../hooks';
import type { EditorContext } from './context';
import { docUi } from './docUi';

const ZOOMS = [1, 1.5, 2, 3];

export function PdfPane(props: EditorContext) {
  const { pdfFor } = useStore(docUi);
  useEffect(() => () => docUi.set((s) => ({ ...s, pdfFor: null })), []);
  return pdfFor === props.session.notebookId ? <Pane {...props} /> : null;
}

/** The canvas gets narrower or moves: fit the page again without losing the place. */
function useRefit({ session, engine }: EditorContext, side: string) {
  useEffect(() => {
    const refit = () => {
      if (!engine || session.notebook.infinite) return;
      const page = currentPage(session.pages, engine.viewport, window.innerHeight);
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
  const portrait = usePortrait();
  const pdfSide = paneSide(portrait, p);
  const split = portrait ? p.pdfSplitPortrait : p.pdfSplit;
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const pane = useRef<HTMLElement>(null);
  const id = props.session.notebookId;
  const file = repository.notebook(id)?.sidePdf ?? null;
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
      await repository.setSidePdf(id, bytes);
    } catch (e) {
      console.error('Side PDF failed', e);
      setError(e instanceof Error ? e.message : 'Не удалось открыть этот PDF');
    }
  };
  const step = (d: number) => setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(z) + d))]!);
  const openButton = (
    <button class="pane-button" onClick={() => input.current?.click()}>{file ? 'Открыть другой PDF' : 'Выбрать PDF'}</button>
  );

  return (
    <section ref={pane} class={`pdf-pane ${pdfSide}`} aria-label="PDF">
      <header>
        {openButton}
        <span class="spacer" />
        {file && (
          <>
            <button class="pane-button" aria-label="Уменьшить PDF" disabled={zoom === ZOOMS[0]} onClick={() => step(-1)}>−</button>
            <button class="pane-button" aria-label="Увеличить PDF" disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => step(1)}>+</button>
          </>
        )}
        <button class="pane-button" onClick={() => prefs.set((q) => (portrait
          ? { ...q, pdfSidePortrait: q.pdfSidePortrait === 'top' ? 'bottom' : 'top' }
          : { ...q, pdfSide: q.pdfSide === 'left' ? 'right' : 'left' }))}>
          {{ left: 'Вправо →', right: '← Влево', top: 'Вниз ↓', bottom: 'Вверх ↑' }[pdfSide]}
        </button>
        <button class="pane-button" onClick={() => docUi.set((s) => ({ ...s, pdfFor: null }))}>Закрыть</button>
      </header>
      {error && <p class="doc-note error">{error}</p>}
      {file ? <PdfPages key={file} file={file} zoom={zoom} /> : <p class="pane-empty">PDF не выбран</p>}
      <Divider side={pdfSide} portrait={portrait} split={split} pane={pane} />
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden
        onChange={(e) => {
          void pick(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }} />
    </section>
  );
}

function usePortrait(): boolean {
  const [portrait, set] = useState(() => matchMedia('(orientation: portrait)').matches);
  useEffect(() => {
    const q = matchMedia('(orientation: portrait)');
    const on = () => set(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return portrait;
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

function PdfPages({ file, zoom }: { file: string; zoom: number }) {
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

  if (failed) return <p class="pane-empty">Не удалось открыть этот PDF</p>;
  if (!loaded) return <p class="pane-empty">Открываю…</p>;
  return (
    <div class="pdf-scroll">
      <div class="pdf-sheets" style={{ width: `${zoom * 100}%` }}>
        {loaded.ratios.map((ratio, i) => <Sheet key={i} doc={loaded.doc} index={i} ratio={ratio} zoom={zoom} />)}
      </div>
    </div>
  );
}

/** Rendered only near the screen, and rendered again when it comes back. */
function Sheet({ doc, index, ratio, zoom }: { doc: PDFDocumentProxy; index: number; ratio: number; zoom: number }) {
  const box = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = box.current!;
    const visible = new IntersectionObserver(([e]) => setNear(e!.isIntersecting), { root: el.closest('.pdf-scroll'), rootMargin: '100% 0px' });
    const size = new ResizeObserver(() => setWidth(el.clientWidth));
    visible.observe(el);
    size.observe(el);
    return () => {
      visible.disconnect();
      size.disconnect();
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
  }, [near, width, zoom]);

  return (
    <div class="pdf-sheet" ref={box} style={{ aspectRatio: `1 / ${ratio}` }}>
      <div ref={holder} />
      <small>{index + 1}</small>
    </div>
  );
}

function drop(holder: HTMLElement | null): void {
  holder?.querySelectorAll('canvas').forEach((c) => {
    release(c);
    c.remove();
  });
}
