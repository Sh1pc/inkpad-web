/** "Отправить": which pages, which format, an optional question. Port of editor/SendSheet.kt. */
import { useEffect, useState } from 'preact/hooks';
import { exportFiles, type ExportFormat } from '../../export/render';
import { currentPage, scopeIndices, type ExportScope } from '../../export/region';
import { createPictureRenderer } from '../../pdf/backgrounds';
import { repository } from '../../state/services';
import { Dialog } from '../components';
import { useStore } from '../hooks';
import { ShareActions } from '../ShareActions';
import type { EditorContext } from './context';
import { docUi } from './docUi';

const QUESTIONS = [
  ['Распознай в LaTeX', 'Распознай рукописный текст и формулы и верни их в LaTeX.'],
  ['Проверь решение', 'Проверь решение по шагам и укажи ошибки.'],
  ['Объясни', 'Объясни этот материал простыми словами.'],
  ['Реши', 'Реши задачу подробно, по шагам.'],
] as const;

const FORMATS: readonly (readonly [ExportFormat, string])[] = [['pdf', 'PDF'], ['png', 'PNG'], ['jpeg', 'JPEG']];

export function SendSheet(props: EditorContext) {
  const { sendFor } = useStore(docUi);
  const open = sendFor === props.session.notebookId;
  useEffect(() => () => docUi.set((s) => ({ ...s, sendFor: null })), []);
  return open ? <SendDialog {...props} /> : null;
}

function Segments<T extends string>({ options, value, onChange }: { options: readonly (readonly [T, string])[]; value: T; onChange(v: T): void }) {
  return (
    <div class="segments">
      {options.map(([id, label]) => (
        <button key={id} class={id === value ? 'selected' : ''} aria-pressed={id === value} onClick={() => onChange(id)}>{label}</button>
      ))}
    </div>
  );
}

function SendDialog({ session, engine }: EditorContext) {
  const [scope, setScope] = useState<ExportScope>('page');
  const [range, setRange] = useState('');
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [question, setQuestion] = useState('');
  const { pages, notebook } = session;
  const [current] = useState(() => (engine ? currentPage(pages, engine.viewport, window.innerHeight) : 0));

  let indices: number[] = [];
  let rangeError: string | null = null;
  try {
    indices = scopeIndices(scope, range, pages.length, current);
  } catch (error) {
    rangeError = error instanceof Error ? error.message : 'Неверный диапазон';
  }

  const prepare = async (progress: (text: string) => void) => {
    const renderer = createPictureRenderer(repository);
    try {
      return await exportFiles({ title: notebook.title, pages, indices, format }, renderer.render, (done) =>
        progress(`Готово страниц: ${done} из ${indices.length}`));
    } finally {
      renderer.close();
    }
  };
  const scopes: (readonly [ExportScope, string])[] = notebook.infinite
    ? [['page', 'Весь холст']]
    : [['page', 'Эта страница'], ['range', 'Страницы…'], ['all', 'Весь конспект']];

  return (
    <Dialog onClose={() => docUi.set((s) => ({ ...s, sendFor: null }))}>
      <h2>Отправить</h2>
      <Segments options={scopes} value={scope} onChange={(v: ExportScope) => setScope(v)} />
      {scope === 'range' && (
        <>
          <input class="field" placeholder="1-3, 5" inputMode="text" value={range} onInput={(e) => setRange(e.currentTarget.value)} />
          <p class={rangeError && range.trim() ? 'doc-note error' : 'doc-note'}>
            {rangeError && range.trim() ? rangeError : `Всего страниц: ${pages.length}`}
          </p>
        </>
      )}
      <Segments options={FORMATS} value={format} onChange={(v: ExportFormat) => setFormat(v)} />
      <p class="doc-note">Подпись или вопрос (необязательно)</p>
      <input class="field" placeholder="Что спросить у ИИ" maxLength={2000} value={question} onInput={(e) => setQuestion(e.currentTarget.value)} />
      <div class="chips">
        {QUESTIONS.map(([label, text]) => (
          <button key={label} class="chip" onClick={() => setQuestion(text)}>{label}</button>
        ))}
      </div>
      <p class="doc-note">«Поделиться» открывает список приложений: Claude, ChatGPT, Gemini, Telegram, Classroom и другие.</p>
      <ShareActions
        signature={JSON.stringify([indices, format, pages.map((p) => p.strokes.length)])}
        prepare={prepare}
        text={question.trim() || undefined}
        disabled={indices.length === 0}
      />
    </Dialog>
  );
}
