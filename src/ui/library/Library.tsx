import { useEffect, useState } from 'preact/hooks';
import { folderPath, subfolders, visibleNotebooks } from '../../model/library';
import type { Notebook, PaperTemplate } from '../../model/types';
import { needsInstallHint, update } from '../../pwa/register';
import { repository } from '../../state/services';
import { Icon, ICONS, IconButton } from '../components';
import { useStore, useSubscribe } from '../hooks';
import { toggleTheme } from '../theme';
import { FileActions } from './FileActions';
import { NewNotebookDialog } from './NewNotebookDialog';
import { NotebookCard } from './NotebookCard';
import { HoldWheel, type WheelItem } from './HoldWheel';
import { ColorPicker, ConfirmDialog, FolderPicker, TextDialog } from './LibraryDialogs';

type Modal =
  | { kind: 'new' }
  | { kind: 'rename'; id: string }
  | { kind: 'color'; id: string }
  | { kind: 'delete'; ids: string[] }
  | { kind: 'move'; ids: string[] }
  | { kind: 'newFolder' }
  | { kind: 'renameFolder'; id: string }
  | { kind: 'deleteFolder'; id: string };

interface Wheel {
  id: string;
  x: number;
  y: number;
}

const wheelItems = (n: Notebook): WheelItem[] => [
  { key: 'pin', label: n.pinned ? 'Открепить' : 'Закрепить' },
  { key: 'rename', label: 'Переименовать' },
  { key: 'color', label: 'Цвет' },
  { key: 'folder', label: 'В папку' },
  { key: 'select', label: 'Выбрать' },
  { key: 'delete', label: 'Удалить', danger: true },
];

export function Library({ dark, open, openSettings }: { dark: boolean; open(id: string): void; openSettings(): void }) {
  useSubscribe(repository);
  const { apply } = useStore(update);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [modal, setModal] = useState<Modal | null>(null);
  const [wheel, setWheel] = useState<Wheel | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fail = (what: string) => (e: unknown) => {
    console.error(what, e);
    setError(what);
  };
  useEffect(() => void repository.load().catch(fail('Не удалось открыть библиотеку')), []);

  const lib = repository.library;
  const searching = query.trim() !== '';
  const notebooks = visibleNotebooks(lib, folderId, query);
  const folders = searching ? [] : subfolders(lib, folderId);
  const path = folderPath(lib, folderId);
  const current = path.at(-1);

  const close = () => setModal(null);
  /** closes the dialog and reports a failed change */
  const after = (p: Promise<unknown>, what: string) => {
    close();
    p.catch(fail(what));
  };
  const exitSelect = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  const selectedIds = [...selected];

  const create = (title: string, template: PaperTemplate, infinite: boolean) => {
    close();
    repository.createNotebook(title || (infinite ? 'Холст' : 'Без названия'), template, infinite, folderId).then(
      (n) => open(n.id),
      fail('Не удалось создать тетрадь'),
    );
  };

  /** runs one action picked from the hold wheel */
  const act = (n: Notebook, key: string) => {
    switch (key) {
      case 'pin':
        void repository.setPinned([n.id], !n.pinned).catch(fail('Не удалось закрепить'));
        break;
      case 'rename':
        setModal({ kind: 'rename', id: n.id });
        break;
      case 'color':
        setModal({ kind: 'color', id: n.id });
        break;
      case 'folder':
        setModal({ kind: 'move', ids: [n.id] });
        break;
      case 'select':
        setSelecting(true);
        setSelected(new Set([n.id]));
        break;
      case 'delete':
        setModal({ kind: 'delete', ids: [n.id] });
        break;
    }
  };

  const renderModal = () => {
    if (!modal) return null;
    switch (modal.kind) {
      case 'new':
        return <NewNotebookDialog onCreate={create} onClose={close} />;
      case 'rename': {
        const n = lib.notebooks.find((x) => x.id === modal.id);
        if (!n) return null;
        return (
          <TextDialog title="Название тетради" initial={n.title} action="Сохранить" onClose={close}
            onSubmit={(t) => after(repository.updateNotebook(n.id, { title: t || 'Без названия' }), 'Не удалось переименовать')} />
        );
      }
      case 'color': {
        const n = lib.notebooks.find((x) => x.id === modal.id);
        if (!n) return null;
        return (
          <ColorPicker current={n.coverColor} onClose={close}
            onPick={(c) => after(repository.updateNotebook(n.id, { coverColor: c }), 'Не удалось сменить цвет')} />
        );
      }
      case 'delete': {
        const ids = modal.ids;
        const one = lib.notebooks.find((x) => x.id === ids[0]);
        const text = ids.length === 1 ? `Тетрадь «${one?.title ?? ''}» и все её страницы будут удалены.` : `Удалить тетрадей: ${ids.length}, вместе со страницами.`;
        return (
          <ConfirmDialog title="Удалить безвозвратно?" text={text} action="Удалить" onClose={close}
            onConfirm={() => {
              exitSelect();
              after(repository.deleteNotebooks(ids), 'Не удалось удалить');
            }} />
        );
      }
      case 'move':
        return (
          <FolderPicker lib={lib} onClose={close}
            onPick={(target) => {
              exitSelect();
              after(repository.moveToFolder(modal.ids, target), 'Не удалось переместить');
            }} />
        );
      case 'newFolder':
        return <TextDialog title="Новая папка" action="Создать" onClose={close}
          onSubmit={(t) => after(repository.createFolder(t || 'Папка', folderId), 'Не удалось создать папку')} />;
      case 'renameFolder': {
        const f = lib.folders.find((x) => x.id === modal.id);
        if (!f) return null;
        return <TextDialog title="Название папки" initial={f.name} action="Сохранить" onClose={close}
          onSubmit={(t) => after(repository.renameFolder(f.id, t || 'Папка'), 'Не удалось переименовать папку')} />;
      }
      case 'deleteFolder': {
        const id = modal.id;
        const parentId = lib.folders.find((x) => x.id === id)?.parentId ?? null;
        return (
          <ConfirmDialog title="Удалить папку?" action="Удалить" onClose={close}
            text="Тетради и вложенные папки переместятся на уровень выше. Тетради не удалятся."
            onConfirm={() => {
              if (folderId === id) setFolderId(parentId);
              after(repository.deleteFolder(id), 'Не удалось удалить папку');
            }} />
        );
      }
    }
  };

  const wheelNotebook = wheel ? lib.notebooks.find((n) => n.id === wheel.id) : undefined;
  const hasSelection = selected.size > 0;

  return (
    <div class="library">
      <header class="lib-top">
        <h1>Inkpad</h1>
        <IconButton icon={ICONS.theme} title="Светлая / тёмная тема" onClick={() => toggleTheme(dark)} />
        <FileActions open={open} />
        <IconButton icon={ICONS.gear} title="Настройки" onClick={openSettings} />
        <button class="button primary" onClick={() => setModal({ kind: 'new' })}>
          <Icon path={ICONS.plus} /> Новая тетрадь
        </button>
      </header>
      <div class="lib-tools">
        <label class="search glass">
          <Icon path={ICONS.search} />
          <input class="field" type="search" placeholder="Поиск по названию" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
        </label>
        <IconButton icon={ICONS.select} title="Выбрать несколько" selected={selecting} onClick={() => (selecting ? exitSelect() : setSelecting(true))} />
        <IconButton icon={ICONS.folder} title="Новая папка" onClick={() => setModal({ kind: 'newFolder' })} />
      </div>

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
      {error && <p class="notice error" onClick={() => setError(null)}>{error}</p>}

      {!searching && (
        <nav class="crumbs">
          <button class={`crumb${folderId === null ? ' current' : ''}`} onClick={() => setFolderId(null)}>Все тетради</button>
          {path.map((f) => (
            <span key={f.id} class="crumb-part">
              <span>›</span>
              <button class={`crumb${f.id === folderId ? ' current' : ''}`} onClick={() => setFolderId(f.id)}>{f.name}</button>
            </span>
          ))}
          {current && (
            <span class="crumb-actions">
              <button class="button" onClick={() => setModal({ kind: 'renameFolder', id: current.id })}>Переименовать папку</button>
              <button class="button danger" onClick={() => setModal({ kind: 'deleteFolder', id: current.id })}>Удалить папку</button>
            </span>
          )}
        </nav>
      )}
      {folders.length > 0 && (
        <ul class="folders">
          {folders.map((f) => (
            <li key={f.id}>
              <button class="folder-chip" onClick={() => setFolderId(f.id)}>
                <Icon path={ICONS.folder} /> {f.name}
              </button>
            </li>
          ))}
        </ul>
      )}

      {notebooks.length === 0 && folders.length === 0 && !error && (
        <p class="empty">{searching ? 'Ничего не найдено' : 'Здесь появятся ваши конспекты.'}</p>
      )}

      <ul class="shelf">
        {notebooks.map((n) => (
          <NotebookCard
            key={n.id}
            notebook={n}
            selecting={selecting}
            selected={selected.has(n.id)}
            onOpen={() => open(n.id)}
            onToggle={() => toggle(n.id)}
            onHold={(x, y) => setWheel({ id: n.id, x, y })}
          />
        ))}
      </ul>

      {selecting && (
        <div class="select-bar glass">
          <button class="button" onClick={exitSelect}>Готово</button>
          <button class="button" disabled={!hasSelection} onClick={() => setModal({ kind: 'move', ids: selectedIds })}>В папку…</button>
          <button class="button" disabled={!hasSelection} onClick={() => { exitSelect(); void repository.setPinned(selectedIds, true).catch(fail('Не удалось закрепить')); }}>Закрепить</button>
          <button class="button danger" disabled={!hasSelection} onClick={() => setModal({ kind: 'delete', ids: selectedIds })}>
            Удалить ({selected.size})
          </button>
        </div>
      )}

      {wheel && wheelNotebook && (
        <HoldWheel
          x={wheel.x}
          y={wheel.y}
          items={wheelItems(wheelNotebook)}
          onCancel={() => setWheel(null)}
          onPick={(key) => {
            setWheel(null);
            act(wheelNotebook, key);
          }}
        />
      )}
      {renderModal()}
    </div>
  );
}
