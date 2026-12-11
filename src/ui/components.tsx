import type { ComponentChildren } from 'preact';

export function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

export const ICONS = {
  back: 'M15 5l-7 7 7 7',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
  finger: 'M9 11V5a1.5 1.5 0 0 1 3 0v6l5 1a2 2 0 0 1 1.6 2.300L17.500 21H11l-5-6 1.500-1.500L9 15z',
  addPage: 'M14 3H6v18h12V7zM12 10v7M8.500 13.500h7',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  theme: 'M20 14.500A8 8 0 1 1 9.500 4a6.500 6.500 0 0 0 10.500 10.500z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  gear: 'M9.72 5.38 L10.24 2.97 L13.76 2.97 L14.28 5.38 L15.07 5.71 L17.14 4.37 L19.63 6.86 L18.29 8.93 L18.62 9.72 L21.03 10.24 L21.03 13.76 L18.62 14.28 L18.29 15.07 L19.63 17.14 L17.14 19.63 L15.07 18.29 L14.28 18.62 L13.76 21.03 L10.24 21.03 L9.72 18.62 L8.93 18.29 L6.86 19.63 L4.37 17.14 L5.71 15.07 L5.38 14.28 L2.97 13.76 L2.97 10.24 L5.38 9.72 L5.71 8.93 L4.37 6.86 L6.86 4.37 L8.93 5.71 Z M9.00 12.00 a3.0 3.0 0 1 0 6.00 0 a3.0 3.0 0 1 0 -6.00 0',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4.3-4.3',
  select: 'M4 6l2 2 3-3M4 14l2 2 3-3M12 6h8M12 14h8',
  pin: 'M9 3h6l-1 6 3 3v2H7v-2l3-3zM12 14v7',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  check: 'M5 12l4 4 9-9',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H5a1 1 0 0 1-1-1zM20 15h-3v5h2a1 1 0 0 0 1-1z',
  play: 'M7 5l12 7-12 7z',
  pause: 'M8 5v14M16 5v14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  close: 'M6 6l12 12M18 6L6 18',
} as const;

interface ButtonProps {
  icon: string;
  title: string;
  onClick: () => void;
  selected?: boolean;
  disabled?: boolean;
}

export function IconButton({ icon, title, onClick, selected, disabled }: ButtonProps) {
  return (
    <button class={`icon-button${selected ? ' selected' : ''}`} title={title} aria-label={title} aria-pressed={selected} disabled={disabled} onClick={onClick}>
      <Icon path={icon} />
    </button>
  );
}

export function Dialog({ children, onClose }: { children: ComponentChildren; onClose: () => void }) {
  return (
    <div class="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="dialog glass" role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}
