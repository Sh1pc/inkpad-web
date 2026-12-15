import { useState } from 'preact/hooks';
import type { PaperTemplate } from '../../model/types';
import { prefs } from '../../state/services';
import { Dialog, Icon, ICONS } from '../components';
import { useStore } from '../hooks';

/** Labels as in the Android app (NewNotebookDialog.kt). */
const NAMES: Record<PaperTemplate, string> = {
  BLANK: 'Чистый', LINED: 'Линейка', GRID: 'Клетка', DOTS: 'Точки', MILLIMETER: 'Миллиметровка', CORNELL: 'Корнелл',
};

/** Order as in Android: the first row, then the rest. */
const A4_PAPERS: readonly PaperTemplate[] = ['BLANK', 'GRID', 'DOTS', 'LINED', 'MILLIMETER', 'CORNELL'];

interface Choice {
  readonly template: PaperTemplate;
  readonly infinite: boolean;
}

interface Props {
  onCreate(title: string, template: PaperTemplate, infinite: boolean): void;
  onClose(): void;
}

function Tile({ choice, selected, onClick, children }: { choice: Choice; selected: boolean; onClick(): void; children?: preact.ComponentChildren }) {
  const label = choice.infinite ? 'Бесконечный холст' : NAMES[choice.template];
  return (
    <div class="paper-tile">
      <button type="button" class={`sheet-button${selected ? ' selected' : ''}`} aria-label={`Бумага: ${label}`} aria-pressed={selected} onClick={onClick}>
        <span class={`sheet paper-${choice.template.toLowerCase()}${choice.infinite ? ' infinite' : ''}`}>
          {choice.infinite && <span class="infinity">∞</span>}
        </span>
        {selected && (
          <span class="tick">
            <Icon path={ICONS.check} />
          </span>
        )}
      </button>
      <span class={`tile-label${selected ? ' selected' : ''}`}>{label}</span>
      {children}
    </div>
  );
}

export function NewNotebookDialog({ onCreate, onClose }: Props) {
  const { canvasGrid } = useStore(prefs);
  const [title, setTitle] = useState('');
  const [choice, setChoice] = useState<Choice>({ template: 'GRID', infinite: false });
  const canvasDefault: PaperTemplate = canvasGrid ? 'GRID' : 'DOTS';
  const [canvasBackground, setCanvasBackground] = useState<PaperTemplate>(canvasDefault);

  const pickCanvas = () => setChoice({ template: canvasBackground, infinite: true });
  const pickBackground = (t: PaperTemplate) => {
    setCanvasBackground(t);
    setChoice({ template: t, infinite: true });
  };
  const submit = (e: Event) => {
    e.preventDefault();
    onCreate(title.trim().slice(0, 120), choice.template, choice.infinite);
  };

  return (
    <Dialog onClose={onClose}>
      <form onSubmit={submit} class="new-notebook">
        <h2>Новый конспект</h2>
        <input class="field" placeholder="Название, например «Матанализ»" maxLength={120} value={title} onInput={(e) => setTitle(e.currentTarget.value)} autoFocus />
        <div class="micro-label">Бумага</div>
        <div class="tile-grid">
          {A4_PAPERS.slice(0, 3).map((t) => (
            <Tile key={t} choice={{ template: t, infinite: false }} selected={!choice.infinite && choice.template === t} onClick={() => setChoice({ template: t, infinite: false })} />
          ))}
          <Tile choice={{ template: canvasBackground, infinite: true }} selected={choice.infinite} onClick={pickCanvas}>
            {choice.infinite && (
              <div class="segments canvas-bg">
                <button type="button" class={canvasBackground === 'DOTS' ? 'selected' : ''} onClick={() => pickBackground('DOTS')}>Точки</button>
                <button type="button" class={canvasBackground === 'GRID' ? 'selected' : ''} onClick={() => pickBackground('GRID')}>Клетка</button>
              </div>
            )}
          </Tile>
          {A4_PAPERS.slice(3).map((t) => (
            <Tile key={t} choice={{ template: t, infinite: false }} selected={!choice.infinite && choice.template === t} onClick={() => setChoice({ template: t, infinite: false })} />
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
