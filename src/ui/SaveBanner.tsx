/** Shown on every screen while some ink could not be saved: retry, or take a .inkpad copy out of the browser. */
import { useEffect, useState } from 'preact/hooks';
import { downloadFiles, shareFiles } from '../export/deliver';
import { datedFileName } from '../export/range';
import { failing } from '../history/failing';
import type { DocumentSession } from '../history/session';
import { useStore } from './hooks';

/** The whole library plus the pages that exist only in memory. */
async function copyFile(sessions: readonly DocumentSession[]): Promise<File> {
  const bytes = new Uint8Array(await sessions[0]!.repo.exportBackup(sessions.flatMap((s) => s.pages)));
  return new File([bytes], `${datedFileName('Inkpad', Date.now())}.inkpad`, { type: 'application/zip' });
}

export function SaveBanner() {
  const sessions = useStore(failing);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** kept when the share sheet needs a second tap; dropped on any other outcome, so it never goes stale */
  const [ready, setReady] = useState<File | null>(null);
  const broken = sessions.length > 0;

  useEffect(() => {
    if (!broken) {
      setNote(null);
      setReady(null);
      return;
    }
    // not supported on iPad Safari; the banner is what protects the ink there
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [broken]);

  if (!broken) return null;

  const save = async () => {
    setBusy(true);
    setNote(null);
    try {
      const file = ready ?? (await copyFile(sessions));
      setReady(null);
      const result = await shareFiles([file]);
      if (result === 'needs-tap') {
        setReady(file);
        setNote('Файл готов — нажмите ещё раз.');
      }
      if (result === 'unsupported') {
        downloadFiles([file]);
        setNote('Файл сохранён в «Загрузки».');
      }
    } catch (error) {
      console.error('Emergency copy failed', error);
      setNote('Не удалось подготовить копию.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="save-banner" role="alert">
      <strong>{sessions[0]!.saveError}</strong>
      <span>{note ?? 'Последние штрихи пока только в памяти. Не закрывайте приложение.'}</span>
      <button class="button primary" disabled={busy} onClick={() => void save()}>{busy ? 'Готовлю файл…' : 'Сохранить копию файлом'}</button>
      <button class="button" onClick={() => sessions.forEach((s) => void s.flush())}>Повторить</button>
    </div>
  );
}
