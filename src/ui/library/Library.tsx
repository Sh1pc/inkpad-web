import { useEffect, useState } from 'preact/hooks';
import { cssColor } from '../../model/color';
import { sortNotebooks } from '../../model/library';
import type { Notebook, PaperTemplate } from '../../model/types';
import { needsInstallHint, update } from '../../pwa/register';
import { repository } from '../../state/services';
import { Dialog, Icon, ICONS, IconButton } from '../components';
import { useStore, useSubscribe } from '../hooks';
import { toggleTheme } from '../theme';
import { FileActions } from './FileActions';
import { NewNotebookDialog } from './NewNotebookDialog';

export function Library({ dark, open }: { dark: boolean; open(id: string): void }) {
  useSubscribe(repository);
  const { apply } = useStore(update);
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState<Notebook | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fail = (what: string) => (e: unknown) => {
    console.error(what, e);
    setError(what);
  };
  useEffect(() => void repository.load().catch(fail('Не удалось открыть библиотеку')), []);

  const create = (title: string, template: PaperTemplate, infinite: boolean) => {
    setCreating(false);
    repository.createNotebook(title, template, infinite).then((n) => open(n.id), fail('Не удалось создать тетрадь'));
  };
  const rename = (n: Notebook) => {
    const title = window.prompt('Название тетради', n.title)?.trim().slice(0, 120);
    setMenu(null);
    if (title) repository.updateNotebook(n.id, { title }).catch(fail('Не удалось переименовать'));
  };
  const remove = (n: Notebook) => {
    setMenu(null);
    if (window.confirm(`Удалить тетрадь «${n.title}»? Это нельзя отменить.`)) {
      repository.deleteNotebook(n.id).catch(fail('Не удалось удалить'));
    }
  };

  const notebooks = sortNotebooks(repository.library.notebooks);
  return (
    <div class="library">
      <header>
        <h1>Inkpad</h1>
        <IconButton icon={ICONS.theme} title="Светлая / тёмная тема" onClick={() => toggleTheme(dark)} />
        <FileActions open={open} />
        <button class="button primary" onClick={() => setCreating(true)}>
          <Icon path={ICONS.plus} /> Новая тетрадь
        </button>
      </header>

      {apply && (
        <p class="notice glass">
          Доступна новая версия. <button class="button" onClick={apply}>Обновить</button>
        </p>
      )}
      {needsInstallHint() && (
        <p class="notice glass">
          Установите приложение, чтобы конспекты не пропали и работали без сети: «Поделиться» → «На экран „Домой“».
        </p>
      )}
      {error && <p class="notice error">{error}</p>}
      {notebooks.length === 0 && !error && <p class="empty">Здесь появятся ваши конспекты.</p>}

      <ul class="shelf">
        {notebooks.map((n) => (
          <li key={n.id}>
            <button class="cover" style={{ background: cssColor(n.coverColor) }} onClick={() => open(n.id)} aria-label={`Открыть ${n.title}`}>
              <span>{n.infinite ? '∞' : n.pageIds.length}</span>
            </button>
            <div class="caption">
              <div>
                <strong>{n.title}</strong>
                <small>{new Date(n.updatedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}</small>
              </div>
              <IconButton icon={ICONS.more} title="Действия" onClick={() => setMenu(n)} />
            </div>
          </li>
        ))}
      </ul>

      {creating && <NewNotebookDialog onCreate={create} onClose={() => setCreating(false)} />}
      {menu && (
        <Dialog onClose={() => setMenu(null)}>
          <h2>{menu.title}</h2>
          <div class="dialog-actions">
            <button class="button" onClick={() => rename(menu)}>Переименовать</button>
            <button class="button danger" onClick={() => remove(menu)}>Удалить</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
