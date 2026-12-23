/** Lecture playback: play/pause, position, speed, list of recordings with delete. Opened by the headphones button. */
import { formatDuration } from '../../lecture/format';
import { ICONS, IconButton } from '../components';
import { useSubscribe } from '../hooks';
import type { EditorContext } from './context';

const SPEEDS = [1, 1.5, 2] as const;

const formatDate = (ms: number): string =>
  new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function confirmDelete(id: string, remove: (id: string) => Promise<void>): void {
  if (window.confirm('Удалить запись? Штрихи останутся, связь со звуком пропадёт')) void remove(id);
}

export function LecturePanel({ lecture }: EditorContext) {
  useSubscribe(lecture);
  const { player } = lecture;
  const rec = lecture.selected;
  const duration = player.durationMs || rec?.durationMs || 0;
  return (
    <>
      {lecture.error && (
        <p class="notice error toast lecture-error" role="alert" onClick={() => lecture.dismissError()}>
          {lecture.error}
        </p>
      )}
      {lecture.listening && rec && (
        <section class="lecture-panel glass" aria-label="Запись лекции">
          <div class="lecture-row">
            <IconButton icon={player.playing ? ICONS.pause : ICONS.play} title={player.playing ? 'Пауза' : 'Слушать'} onClick={() => void lecture.togglePlay()} />
            <span class="lecture-time">{formatDuration(player.positionMs)} / {formatDuration(duration)}</span>
            <input
              type="range"
              class="lecture-seek"
              min={0}
              max={Math.max(duration, 1)}
              value={Math.min(player.positionMs, duration)}
              aria-label="Позиция записи"
              onInput={(e) => player.seek(Number(e.currentTarget.value))}
            />
            <div class="segments">
              {SPEEDS.map((s) => (
                <button key={s} class={player.speed === s ? 'selected' : ''} aria-pressed={player.speed === s} onClick={() => player.setSpeed(s)}>
                  {s === 1 ? '1×' : `${s}×`}
                </button>
              ))}
            </div>
            <IconButton icon={ICONS.close} title="Закрыть" onClick={() => lecture.setListening(false)} />
          </div>
          <p class="lecture-hint">Коснитесь записи в конспекте — звук с этого места</p>
          <ul class="lecture-list">
            {lecture.recordings.map((r) => (
              <li key={r.id} class={r.id === rec.id ? 'selected' : ''}>
                <button class="lecture-pick" onClick={() => void lecture.select(r.id)}>
                  <span>{formatDate(r.startedAt)}{r.recovered && ' · восстановлена'}</span>
                  <span>{formatDuration(r.durationMs)}</span>
                </button>
                <IconButton icon={ICONS.trash} title="Удалить запись" onClick={() => confirmDelete(r.id, (id) => lecture.deleteRecording(id))} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
