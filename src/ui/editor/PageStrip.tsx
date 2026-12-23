import { useEffect, useRef, useState } from 'preact/hooks';
import { prefs } from '../../state/services';
import { useMedia, useStore } from '../hooks';
import { ICONS, IconButton } from '../components';
import { PageThumb } from '../PageThumb';
import type { EditorContext } from './context';

const fail = (what: string) => (e: unknown) => {
  console.error(what, e);
  window.alert(what);
};

/** Thumbnails of every page of an A4 notebook: tap to jump, and add, move or delete pages. */
export function PageStrip({ session, engine }: EditorContext) {
  const [current, setCurrent] = useState(0);
  const narrow = useMedia('(max-width: 600px)');
  const { pageStripOpen } = useStore(prefs);
  useEffect(() => {
    if (!engine) return;
    const follow = () => setCurrent(engine.currentPage());
    follow();
    return engine.onViewport(follow);
  }, [engine]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => list.current?.querySelector('.selected')?.scrollIntoView({ block: 'nearest' }), [current, pageStripOpen]);
  const setOpen = (open: boolean) => prefs.set((p) => ({ ...p, pageStripOpen: open }));
  if (session.notebook.infinite) return null;

  const pages = session.pages;
  const index = Math.min(current, pages.length - 1);
  const go = (i: number) => {
    setCurrent(i);
    engine?.scrollToPage(i);
  };
  const add = () =>
    session.addPage().then(() => go(session.pages.length - 1), fail('Не удалось добавить страницу'));
  const move = (delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= pages.length) return;
    session.movePage(index, to).then(() => go(to), fail('Не удалось переставить страницу'));
  };
  const remove = () => {
    if (pages.length <= 1 || !window.confirm('Удалить страницу безвозвратно?')) return;
    const id = pages[index]!.id;
    session.deletePage(id).then(() => go(Math.max(0, index - 1)), fail('Не удалось удалить страницу'));
  };

  if (narrow && !pageStripOpen) {
    return (
      <button class="glass strip-toggle" aria-label={`Страницы: ${index + 1} из ${pages.length}. Развернуть`} onClick={() => setOpen(true)}>
        {index + 1}/{pages.length}
      </button>
    );
  }

  return (
    <aside class="glass page-strip" aria-label="Страницы">
      <div class="strip-list" ref={list}>
        {pages.map((p, i) => (
          <button key={p.id} class={`strip-thumb${i === index ? ' selected' : ''}`} aria-label={`Страница ${i + 1}`} onClick={() => go(i)}>
            <PageThumb page={p} />
            <span>{i + 1}</span>
          </button>
        ))}
      </div>
      <div class="strip-actions">
        {narrow && <IconButton icon={ICONS.close} title="Свернуть страницы" onClick={() => setOpen(false)} />}
        <IconButton icon={ICONS.addPage} title="Добавить страницу" onClick={add} />
        <IconButton icon={ICONS.up} title="Переставить выше" disabled={index === 0} onClick={() => move(-1)} />
        <IconButton icon={ICONS.down} title="Переставить ниже" disabled={index >= pages.length - 1} onClick={() => move(1)} />
        <IconButton icon={ICONS.trash} title="Удалить страницу" disabled={pages.length <= 1} onClick={remove} />
      </div>
    </aside>
  );
}
