import { prefs, toolSettings } from '../../state/services';
import { withTool } from '../../state/toolSettings';
import { TOOLS } from '../../tools/registry';
import { formatDuration } from '../../lecture/format';
import { ICONS, IconButton } from '../components';
import { useStore, useSubscribe } from '../hooks';
import { toggleTheme } from '../theme';
import type { EditorContext } from './context';
import { DocButtons } from './DocButtons';

export function TopBar({ session, engine, lecture, zoom, dark, close }: EditorContext) {
  const tools = useStore(toolSettings);
  const { fingerDraw, toolbarVisible } = useStore(prefs);
  useSubscribe(lecture);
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
  return (
    <nav class="top-bar">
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
        <IconButton icon={ICONS.undo} title="Отменить" disabled={!session.canUndo} onClick={() => session.undo()} />
        <IconButton icon={ICONS.redo} title="Повторить" disabled={!session.canRedo} onClick={() => session.redo()} />
        <IconButton icon={ICONS.finger} title="Рисовать пальцем" selected={fingerDraw} onClick={() => prefs.set((p) => ({ ...p, fingerDraw: !p.fingerDraw }))} />
        {!session.notebook.infinite && <IconButton icon={ICONS.addPage} title="Добавить страницу" onClick={addPage} />}
        <button class="zoom" title="Сбросить масштаб" onClick={() => engine?.resetView()}>{Math.round(zoom * 100)}%</button>
        <DocButtons notebookId={session.notebookId} />
        <IconButton icon={ICONS.theme} title="Светлая / тёмная тема" onClick={() => toggleTheme(dark)} />
        <IconButton icon={ICONS.gear} title="Настройки" onClick={() => (location.hash = `#/settings/${session.notebookId}`)} />
      </div>
      <div class="glass group">
        <IconButton icon={ICONS.mic} title={lecture.recording ? 'Остановить запись' : 'Записать лекцию'} selected={lecture.recording} onClick={() => void lecture.toggleRecording()} />
        {lecture.recording && <span class="rec-time">● {formatDuration(lecture.elapsedMs)}</span>}
        {lecture.recordings.length > 0 && (
          <IconButton icon={ICONS.headphones} title="Записи лекций" selected={lecture.listening} onClick={() => lecture.setListening(!lecture.listening)} />
        )}
      </div>
    </nav>
  );
}
