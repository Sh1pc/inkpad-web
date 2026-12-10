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
