/** "Поделиться" / "Скачать" for a file that is built on demand. */
import { useState } from 'preact/hooks';
import { downloadFiles, shareFiles } from '../export/deliver';

interface Props {
  /** changes whenever the file would be different */
  readonly signature: string;
  readonly prepare: (progress: (text: string) => void) => Promise<File[]>;
  readonly text?: string;
  readonly disabled?: boolean;
}

export function ShareActions({ signature, prepare, text, disabled }: Props) {
  const [ready, setReady] = useState<{ signature: string; files: File[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const run = async (deliver: (files: File[]) => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      let files = ready?.signature === signature ? ready.files : null;
      if (!files) {
        files = await prepare((t) => setMessage({ text: t }));
        setReady({ signature, files });
        setMessage(null);
      }
      await deliver(files);
    } catch (error) {
      console.error('Export failed', error);
      setMessage({ text: error instanceof Error ? error.message : 'Не удалось подготовить файл', error: true });
    } finally {
      setBusy(false);
    }
  };
  const download = (files: File[]) => {
    downloadFiles(files);
    setMessage({ text: 'Файл сохранён в «Загрузки».' });
  };
  const share = () =>
    run(async (files) => {
      const result = await shareFiles(files, text);
      if (result === 'needs-tap') setMessage({ text: 'Файл готов — нажмите «Поделиться» ещё раз.' });
      if (result === 'unsupported') download(files);
    });

  return (
    <>
      {message && <p class={message.error ? 'doc-note error' : 'doc-note'} role="status">{message.text}</p>}
      <div class="dialog-actions">
        <button class="button" disabled={busy || disabled} onClick={() => run(async (f) => download(f))}>Скачать</button>
        <button class="button primary share-main" disabled={busy || disabled} onClick={share}>
          {busy ? 'Готовлю файл…' : 'Поделиться'}
        </button>
      </div>
    </>
  );
}
