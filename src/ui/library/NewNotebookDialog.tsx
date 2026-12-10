import { useState } from 'preact/hooks';
import { PAPER_TEMPLATES, type PaperTemplate } from '../../model/types';
import { Dialog } from '../components';

const NAMES: Record<PaperTemplate, string> = {
  BLANK: 'Чистая', LINED: 'Линейка', GRID: 'Клетка', DOTS: 'Точки', MILLIMETER: 'Миллиметровка', CORNELL: 'Корнелл',
};

interface Props {
  onCreate(title: string, template: PaperTemplate, infinite: boolean): void;
  onClose(): void;
}

export function NewNotebookDialog({ onCreate, onClose }: Props) {
  const [title, setTitle] = useState('');
  const [template, setTemplate] = useState<PaperTemplate>('GRID');
  const [infinite, setInfinite] = useState(false);
  const submit = (e: Event) => {
    e.preventDefault();
    onCreate(title.trim().slice(0, 120) || 'Новая тетрадь', template, infinite);
  };
  return (
    <Dialog onClose={onClose}>
      <form onSubmit={submit}>
        <h2>Новая тетрадь</h2>
        <input class="field" placeholder="Название" maxLength={120} value={title} onInput={(e) => setTitle(e.currentTarget.value)} autoFocus />
        <div class="segments">
          <button type="button" class={infinite ? '' : 'selected'} onClick={() => setInfinite(false)}>Страницы A4</button>
          <button type="button" class={infinite ? 'selected' : ''} onClick={() => setInfinite(true)}>Бесконечный холст</button>
        </div>
        <div class="templates">
          {PAPER_TEMPLATES.map((t) => (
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
