import { useState } from 'preact/hooks';
import { PAPER_TEMPLATES, type PaperTemplate } from '../../model/types';
import { prefs } from '../../state/services';
import { Dialog } from '../components';
import { useStore } from '../hooks';

const NAMES: Record<PaperTemplate, string> = {
  BLANK: 'Чистая', LINED: 'Линейка', GRID: 'Клетка', DOTS: 'Точки', MILLIMETER: 'Миллиметровка', CORNELL: 'Корнелл',
};

/** An infinite canvas has no sheet: only its background can be chosen. */
const CANVAS_BACKGROUNDS: readonly PaperTemplate[] = ['DOTS', 'GRID'];

interface Props {
  onCreate(title: string, template: PaperTemplate, infinite: boolean): void;
  onClose(): void;
}

export function NewNotebookDialog({ onCreate, onClose }: Props) {
  const { canvasGrid } = useStore(prefs);
  const [title, setTitle] = useState('');
  const [infinite, setInfinite] = useState(false);
  const [template, setTemplate] = useState<PaperTemplate>('LINED');
  const choices = infinite ? CANVAS_BACKGROUNDS : PAPER_TEMPLATES;

  const pickKind = (canvas: boolean) => {
    setInfinite(canvas);
    setTemplate(canvas ? (canvasGrid ? 'GRID' : 'DOTS') : 'LINED');
  };
  const submit = (e: Event) => {
    e.preventDefault();
    onCreate(title.trim().slice(0, 120), template, infinite);
  };
  return (
    <Dialog onClose={onClose}>
      <form onSubmit={submit}>
        <h2>Новая тетрадь</h2>
        <input class="field" placeholder="Название" maxLength={120} value={title} onInput={(e) => setTitle(e.currentTarget.value)} autoFocus />
        <div class="segments">
          <button type="button" class={infinite ? '' : 'selected'} onClick={() => pickKind(false)}>Страницы A4</button>
          <button type="button" class={infinite ? 'selected' : ''} onClick={() => pickKind(true)}>Бесконечный холст</button>
        </div>
        <div class="templates">
          {choices.map((t) => (
            <button type="button" key={t} class={t === template ? 'selected' : ''} onClick={() => setTemplate(t)}>
              <span class={`paper-preview paper-${t.toLowerCase()}`} />
              {NAMES[t]}
            </button>
          ))}
        </div>
        <div class="dialog-actions">
          <button type="button" class="button" onClick={onClose}>Отмена</button>
          <button type="submit" class="button primary">Создать</button>
        </div>
      </form>
    </Dialog>
  );
}
