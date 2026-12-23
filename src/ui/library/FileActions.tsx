/** Library header: import a PDF, save or restore the .inkpad backup. */
import { useRef, useState } from 'preact/hooks';
import { datedFileName } from '../../export/range';
import { importPdf } from '../../pdf/importPdf';
import { repository } from '../../state/services';
import { Dialog } from '../components';
import { ShareActions } from '../ShareActions';
import '../docs.css';

export function FileActions({ open }: { open(id: string): void }) {
  const pdf = useRef<HTMLInputElement>(null);
  const backup = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const fail = (what: string) => (e: unknown) => {
    console.error(what, e);
    setMessage({ text: e instanceof Error && /[а-я]/i.test(e.message) ? e.message : what, error: true });
  };
  const addPdf = async (file: File) => {
    setImporting(true);
    setMessage(null);
    try {
      open((await importPdf(repository, file)).id);
    } catch (e) {
      fail('Не удалось импортировать PDF')(e);
    } finally {
      setImporting(false);
    }
  };
  const restore = async (file: File) => {
    setMessage({ text: 'Восстанавливаю…' });
    await new Promise((done) => setTimeout(done, 50));
    try {
      const { notebooks, lost } = await repository.importBackup(new Uint8Array(await file.arrayBuffer()));
      setMessage({ text: `Добавлено тетрадей: ${notebooks}${lost.length > 0 ? `. Не удалось прочитать: ${lost.join('; ')}` : ''}`, error: lost.length > 0 });
    } catch (e) {
      fail('Это не похоже на копию Inkpad (.inkpad)')(e);
    }
  };
  const prepare = async () => {
    const bytes = new Uint8Array(await repository.exportBackup());
    return [new File([bytes], `${datedFileName('Inkpad', Date.now())}.inkpad`, { type: 'application/zip' })];
  };
  const picked = (use: (f: File) => Promise<void>) => (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void use(file);
  };

  return (
    <>
      <button class="button" disabled={importing} onClick={() => pdf.current?.click()}>{importing ? 'Импортирую…' : 'Импорт PDF'}</button>
      <button class="button" onClick={() => { setMessage(null); setDialog(true); }}>Копия</button>
      <input ref={pdf} type="file" accept="application/pdf,.pdf" hidden onChange={picked(addPdf)} />
      {/* no accept filter: iPadOS greys out unknown extensions like .inkpad */}
      <input ref={backup} type="file" hidden onChange={picked(restore)} />
      {message && !dialog && <p class={message.error ? 'doc-toast error' : 'doc-toast'} onClick={() => setMessage(null)}>{message.text}</p>}
      {dialog && (
        <Dialog onClose={() => setDialog(false)}>
          <h2>Резервная копия</h2>
          <p class="doc-note">Все тетради в одном файле .inkpad. Он открывается и в версии для Android.</p>
          <button class="button" onClick={() => backup.current?.click()}>Восстановить из файла…</button>
          {message && <p class={message.error ? 'doc-note error' : 'doc-note'}>{message.text}</p>}
          <ShareActions signature={String(repository.library.notebooks.map((n) => n.updatedAt))} prepare={prepare} />
        </Dialog>
      )}
    </>
  );
}
