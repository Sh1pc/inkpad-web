/** A PDF beside the notes. Port of editor/ui/PdfPane.kt. */
import { useEffect, useRef, useState } from 'preact/hooks';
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
  const { pdfSide } = useStore(prefs);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = props.session.notebookId;
  const file = repository.notebook(id)?.sidePdf ?? null;
  useRefit(props, pdfSide);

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
    <section class={`pdf-pane ${pdfSide}`} aria-label="PDF">
      <header>
        {openButton}
        <span class="spacer" />
        {file && (
          <>
            <button class="pane-button" aria-label="Уменьшить PDF" disabled={zoom === ZOOMS[0]} onClick={() => step(-1)}>−</button>
            <button class="pane-button" aria-label="Увеличить PDF" disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => step(1)}>+</button>
          </>
        )}
        <button class="pane-button" onClick={() => prefs.set((p) => ({ ...p, pdfSide: p.pdfSide === 'left' ? 'right' : 'left' }))}>
          {pdfSide === 'left' ? 'Вправо →' : '← Влево'}
        </button>
        <button class="pane-button" onClick={() => docUi.set((s) => ({ ...s, pdfFor: null }))}>Закрыть</button>
      </header>
      {error && <p class="doc-note error">{error}</p>}
      {file ? <PdfPages key={file} file={file} zoom={zoom} /> : <p class="pane-empty">PDF не выбран</p>}
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden
        onChange={(e) => {
          void pick(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }} />
    </section>
  );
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
