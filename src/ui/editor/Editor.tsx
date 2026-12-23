import { useEffect, useRef, useState } from 'preact/hooks';
import { CanvasEngine, type EnginePlace } from '../../engine/engine';
import { DocumentSession } from '../../history/session';
import { createBackgrounds } from '../../pdf/backgrounds';
import { LectureController } from '../../lecture/controller';
import { prefs, repository, toolSettings } from '../../state/services';
import { styleOf } from '../../state/toolSettings';
import { radial } from '../../tools/radialStore';
import { toolById } from '../../tools/registry';
import { useSubscribe } from '../hooks';
import { PANELS } from './panels';

const screenDensity = () => window.devicePixelRatio || 1;

function startPlace(session: DocumentSession): EnginePlace | null {
  const place = session.notebook.lastPlace;
  return place ? { ...place, scale: place.scale ? place.scale / screenDensity() : null } : null;
}

export function Editor({ id, dark, close }: { id: string; dark: boolean; close(): void }) {
  const [session, setSession] = useState<DocumentSession | null>(null);
  const [engine, setEngine] = useState<CanvasEngine | null>(null);
  const [lecture, setLecture] = useState<LectureController | null>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  useSubscribe(session);
  useSubscribe(prefs);

  useEffect(() => {
    let alive = true;
    DocumentSession.open(repository, id).then(
      (s) => alive && setSession(s),
      (e: unknown) => {
        console.error('Open failed', e);
        if (alive) setError(e instanceof Error ? e.message : 'Не удалось открыть тетрадь');
      },
    );
    return () => void (alive = false);
  }, [id]);

  useEffect(() => {
    if (!session || !host.current) return;
    const audio = new LectureController(repository, session.notebookId);
    const created = new CanvasEngine(
      host.current,
      {
        pages: () => session.pages,
        commit: (pageId, cmd) => {
          session.commit(pageId, cmd);
          audio.onCommit(cmd);
        },
        get strokeTapped() {
          return audio.listening ? (_pageId: string, strokeId: string) => audio.tapStroke(strokeId) : undefined;
        },
        tool: () => {
          const s = toolSettings.get();
          return { def: toolById(s.tool), style: styleOf(s) };
        },
        fingerDraws: () => prefs.get().fingerDraw,
        predict: () => prefs.get().predict,
        undo: () => session.undo(),
        redo: () => session.redo(),
        writing: (active) => {
          // panels must not swallow the pen while it passes over them
          document.body.classList.toggle('writing', active);
          session.hold(active);
        },
        viewportChanged: (v) => setZoom(Math.round(v.scale * 100) / 100),
        scratchOut: () => prefs.get().scratchOut,
        holdToShape: () => prefs.get().holdToShape,
        // read on every press, so the setting works without reopening the notebook
        get radial() {
          return prefs.get().radialMenu ? radial : undefined;
        },
      },
      { desynchronized: prefs.get().desynchronized, backgrounds: createBackgrounds(repository), place: startPlace(session) },
    );
    const off = session.subscribe(() => created.refresh());
    const remember = () => {
      const at = created.place();
      if (!at) return;
      const round = (v: number) => Math.round(v * 100) / 100;
      const scale = at.scale && Math.round(at.scale * screenDensity() * 1000) / 1000;
      const place = { pageId: at.pageId, index: at.index, x: round(at.x), y: round(at.y), scale };
      if (repository.notebook(session.notebookId)) repository.saveLastPlace(session.notebookId, place).catch((e: unknown) => console.warn('Place not saved', e));
    };
    const save = () => {
      if (document.visibilityState === 'hidden') remember();
      void session.flush();
    };
    document.addEventListener('visibilitychange', save);
    window.addEventListener('pagehide', save);
    setEngine(created);
    setLecture(audio);
    return () => {
      off();
      document.removeEventListener('visibilitychange', save);
      window.removeEventListener('pagehide', save);
      remember();
      created.dispose();
      void audio.dispose().then(() => session.flush());
      setEngine(null);
      setLecture(null);
    };
  }, [session]);

  useEffect(() => engine?.setDark(dark), [engine, dark]);

  if (error) {
    return (
      <div class="library">
        <p class="notice error">{error}</p>
        <button class="button" onClick={close}>К библиотеке</button>
      </div>
    );
  }
  return (
    <div class="editor">
      <div class="canvas-host" ref={host} />
      {session && lecture && PANELS.map(({ id: key, component: Panel }) => (
        <Panel key={key} session={session} engine={engine} lecture={lecture} zoom={zoom} dark={dark} close={close} />
      ))}
      {prefs.get().gestureHint && <p class="gesture-hint">Два пальца — масштаб и перемещение · касание двумя — отмена · тремя — повтор · удержание — меню</p>}
    </div>
  );
}
