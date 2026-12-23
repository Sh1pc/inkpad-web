import { useEffect, useRef, useState } from 'preact/hooks';
import { cssColor } from '../../model/color';
import type { Notebook, Page } from '../../model/types';
import { repository } from '../../state/services';
import { Icon, ICONS } from '../components';
import { PageThumb, useNear } from '../PageThumb';

/** Hold this long without moving to open the action wheel. */
const HOLD_MS = 450;
/** Moving further than this cancels the hold, so scrolling still works. */
const SLOP_PX = 10;

interface Props {
  notebook: Notebook;
  selecting: boolean;
  selected: boolean;
  onOpen(): void;
  onToggle(): void;
  onHold(x: number, y: number): void;
}

const dateLabel = (t: number) => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });

export function NotebookCard({ notebook: n, selecting, selected, onOpen, onToggle, onHold }: Props) {
  const [page, setPage] = useState<Page | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef({ x: 0, y: 0 });
  /** the hold already opened the wheel, so the click that follows the lift is ignored */
  const held = useRef(false);
  const firstId = n.pageIds[0] ?? null;
  const cover = useRef<HTMLButtonElement>(null);
  const near = useNear(cover);
  const loaded = useRef('');

  useEffect(() => {
    const version = `${firstId} ${n.updatedAt}`;
    if (!firstId || !near || loaded.current === version) return;
    let alive = true;
    repository.loadPage(firstId).then((p) => {
      if (!alive) return;
      loaded.current = version;
      setPage(p);
    }, () => undefined);
    return () => void (alive = false);
  }, [firstId, n.updatedAt, near]);

  const cancel = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancel, []);

  const down = (e: PointerEvent) => {
    held.current = false;
    start.current = { x: e.clientX, y: e.clientY };
    cancel();
    timer.current = setTimeout(() => {
      timer.current = null;
      held.current = true;
      onHold(start.current.x, start.current.y);
    }, HOLD_MS);
  };
  const move = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > SLOP_PX) cancel();
  };
  const click = () => {
    if (held.current) {
      held.current = false;
      return;
    }
    if (selecting) onToggle();
    else onOpen();
  };

  return (
    <li class={`shelf-item${selected ? ' selected' : ''}`}>
      <button
        ref={cover}
        class="cover"
        style={{ background: cssColor(n.coverColor) }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onContextMenu={(e) => e.preventDefault()}
        onClick={click}
        aria-label={n.title}
        aria-pressed={selecting ? selected : undefined}
      >
        <PageThumb page={page} />
        {n.pinned && (
          <span class="badge pin">
            <Icon path={ICONS.pin} />
          </span>
        )}
        {selecting && <span class={`check${selected ? ' on' : ''}`}>{selected && <Icon path={ICONS.check} />}</span>}
        {!n.infinite && <span class="count">{n.pageIds.length}</span>}
      </button>
      <div class="caption">
        <div>
          <strong>{n.title}</strong>
          <small>{dateLabel(n.updatedAt)}</small>
        </div>
      </div>
    </li>
  );
}
