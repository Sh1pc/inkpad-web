import { prefs, toolSettings } from '../../state/services';
import { withTool } from '../../state/toolSettings';
import { TOOLS } from '../../tools/registry';
import { formatDuration } from '../../lecture/format';
import { Icon, ICONS, IconButton } from '../components';
import { useStore, useSubscribe } from '../hooks';
import { toggleTheme } from '../theme';
import type { EditorContext } from './context';
import { docUi } from './docUi';
import { inlineCount } from './barLayout';
import { useEffect, useRef, useState } from 'preact/hooks';
import '../docs.css';

const PDF_ICON = 'M4 4h16v16H4zM12 4v16M7 9h2M7 13h2';
const SEND_ICON = 'M12 15V4M8 7.500L12 3.500l4 4M6 11H5v9h14v-9h-1';

interface Action {
  readonly key: string;
  readonly icon: string;
  readonly title: string;
  readonly onClick: () => void;
  readonly selected?: boolean;
  readonly disabled?: boolean;
}

/** Width of the element, kept up to date. */
function useWidth(visible: boolean) {
  const ref = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(window.innerWidth);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const editor = el.closest<HTMLElement>('.editor');
    const measure = () => {
      setWidth(el.clientWidth);
      // the bar wraps into more rows on a narrow screen: panels below it read its height
      editor?.style.setProperty('--bar-h', `${el.offsetHeight}px`);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [visible]);
  return [ref, width] as const;
}

export function TopBar({ session, engine, lecture, zoom, dark, close }: EditorContext) {
  const tools = useStore(toolSettings);
  const { fingerDraw, toolbarVisible } = useStore(prefs);
  useSubscribe(lecture);
  const { pdfFor } = useStore(docUi);
  const [bar, width] = useWidth(toolbarVisible);
  const [menu, setMenu] = useState(false);
  const addPage = () => {
    session.addPage().then(
      () => {
        engine?.refresh();
        engine?.scrollToPage(session.pages.length - 1);
      },
      (e: unknown) => {
        console.error('Add page failed', e);
        window.alert('Не удалось добавить страницу');
      },
    );
  };
  if (!toolbarVisible) {
    // the bar is hidden by setting: keep a way back and a way to show it again
    return (
      <nav class="top-bar">
        <div class="glass group">
          <IconButton icon={ICONS.back} title="К библиотеке" onClick={close} />
          <IconButton icon={ICONS.gear} title="Показать верхнюю панель" onClick={() => prefs.set((p) => ({ ...p, toolbarVisible: true }))} />
        </div>
      </nav>
    );
  }
  const id = session.notebookId;
  const pdfOpen = pdfFor === id;
  // in priority order: the last ones move into the menu first
  const actions: Action[] = [
    { key: 'undo', icon: ICONS.undo, title: 'Отменить', disabled: !session.canUndo, onClick: () => session.undo() },
    { key: 'redo', icon: ICONS.redo, title: 'Повторить', disabled: !session.canRedo, onClick: () => session.redo() },
    { key: 'finger', icon: ICONS.finger, title: 'Рисовать пальцем', selected: fingerDraw, onClick: () => prefs.set((p) => ({ ...p, fingerDraw: !p.fingerDraw })) },
    ...(session.notebook.infinite ? [] : [{ key: 'page', icon: ICONS.addPage, title: 'Добавить страницу', onClick: addPage }]),
    { key: 'mic', icon: ICONS.mic, title: lecture.recording ? 'Остановить запись' : 'Записать лекцию', selected: lecture.recording, onClick: () => void lecture.toggleRecording() },
    { key: 'pdf', icon: PDF_ICON, title: 'PDF рядом с конспектом', selected: pdfOpen, onClick: () => docUi.set((s) => ({ ...s, pdfFor: pdfOpen ? null : id })) },
    { key: 'send', icon: SEND_ICON, title: 'Отправить', onClick: () => docUi.set((s) => ({ ...s, sendFor: id })) },
    ...(lecture.recordings.length > 0 ? [{ key: 'listen', icon: ICONS.headphones, title: 'Записи лекций', selected: lecture.listening, onClick: () => lecture.setListening(!lecture.listening) }] : []),
    { key: 'theme', icon: ICONS.theme, title: 'Светлая / тёмная тема', onClick: () => toggleTheme(dark) },
    { key: 'settings', icon: ICONS.gear, title: 'Настройки', onClick: () => (location.hash = `#/settings/${id}`) },
  ];
  // the rest of the row: back + title (≥ 120), the tool buttons and the zoom label
  const room = width - 120 - TOOLS.length * 44 - 64 - (lecture.recording ? 80 : 0);
  const shown = inlineCount(actions.length, room);
  const inline = actions.slice(0, shown);
  const overflow = actions.slice(shown);
  return (
    <nav class="top-bar" ref={bar}>
      <div class="glass group">
        <IconButton icon={ICONS.back} title="К библиотеке" onClick={close} />
        <span class="title">{session.notebook.title}</span>
      </div>
      <div class="glass group">
        {TOOLS.map((t) => (
          <IconButton key={t.id} icon={t.icon} title={t.title} selected={tools.tool === t.id} onClick={() => toolSettings.set((s) => withTool(s, t.id))} />
        ))}
      </div>
      <div class="glass group">
        {inline.map((a) => <IconButton key={a.key} icon={a.icon} title={a.title} selected={a.selected} disabled={a.disabled} onClick={a.onClick} />)}
        <button class="zoom" title="Сбросить масштаб" onClick={() => {
          const page = engine?.currentPage() ?? 0;
          engine?.resetView();
          if (!session.notebook.infinite) engine?.scrollToPage(page);
        }}>{Math.round(zoom * 100)}%</button>
        {lecture.recording && <span class="rec-time">● {formatDuration(lecture.elapsedMs)}</span>}
        {overflow.length > 0 && <IconButton icon={ICONS.more} title="Ещё" selected={menu} onClick={() => setMenu(!menu)} />}
      </div>
      {menu && overflow.length > 0 && (
        <div class="bar-menu-scrim" onClick={() => setMenu(false)}>
          <div class="bar-menu glass" role="menu" onClick={(e) => e.stopPropagation()}>
            {overflow.map((a) => (
              <button key={a.key} role="menuitem" class={a.selected ? 'selected' : ''} disabled={a.disabled}
                onClick={() => {
                  setMenu(false);
                  a.onClick();
                }}>
                <Icon path={a.icon} /> {a.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </nav>
  );
}
