import { useState } from 'preact/hooks';
import { COVER_COLORS, cssColor } from '../../model/color';
import { folderPath } from '../../model/library';
import type { LibraryIndex } from '../../model/types';
import { Dialog } from '../components';

interface TextProps {
  title: string;
  initial?: string;
  action: string;
  onSubmit(text: string): void;
  onClose(): void;
}

/** One line of text: rename a notebook or folder, or name a new folder. */
export function TextDialog({ title, initial = '', action, onSubmit, onClose }: TextProps) {
  const [value, setValue] = useState(initial);
  const submit = (e: Event) => {
    e.preventDefault();
    onSubmit(value.trim().slice(0, 120));
  };
  return (
    <Dialog onClose={onClose}>
      <form onSubmit={submit}>
        <h2>{title}</h2>
        <input class="field" maxLength={120} value={value} onInput={(e) => setValue(e.currentTarget.value)} autoFocus />
        <div class="dialog-actions">
          <button type="button" class="button" onClick={onClose}>Отмена</button>
          <button type="submit" class="button primary">{action}</button>
        </div>
      </form>
    </Dialog>
  );
}

interface ConfirmProps {
  title: string;
  text: string;
  action: string;
  onConfirm(): void;
  onClose(): void;
}

export function ConfirmDialog({ title, text, action, onConfirm, onClose }: ConfirmProps) {
  return (
    <Dialog onClose={onClose}>
      <h2>{title}</h2>
      <p class="dialog-text">{text}</p>
      <div class="dialog-actions">
        <button type="button" class="button" onClick={onClose}>Отмена</button>
        <button type="button" class="button danger" onClick={onConfirm}>{action}</button>
      </div>
    </Dialog>
  );
}

/** Pick a destination folder; `null` is the top level. */
export function FolderPicker({ lib, onPick, onClose }: { lib: LibraryIndex; onPick(folderId: string | null): void; onClose(): void }) {
  const options = lib.folders
    .map((f) => ({ id: f.id, label: folderPath(lib, f.id).map((x) => x.name).join(' / ') }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ru'));
  return (
    <Dialog onClose={onClose}>
      <h2>В папку</h2>
      <ul class="folder-list">
        <li><button class="folder-option" onClick={() => onPick(null)}>Без папки</button></li>
        {options.map((o) => (
          <li key={o.id}><button class="folder-option" onClick={() => onPick(o.id)}>{o.label}</button></li>
        ))}
      </ul>
      {options.length === 0 && <p class="dialog-text">Папок пока нет. Создайте папку кнопкой на экране библиотеки.</p>}
      <div class="dialog-actions">
        <button type="button" class="button" onClick={onClose}>Отмена</button>
      </div>
    </Dialog>
  );
}

export function ColorPicker({ current, onPick, onClose }: { current: number; onPick(color: number): void; onClose(): void }) {
  return (
    <Dialog onClose={onClose}>
      <h2>Цвет обложки</h2>
      <div class="color-grid">
        {COVER_COLORS.map((c) => (
          <button key={c} class={`swatch${c === current ? ' selected' : ''}`} style={{ background: cssColor(c) }} aria-label="Выбрать цвет" onClick={() => onPick(c)} />
        ))}
      </div>
    </Dialog>
  );
}
