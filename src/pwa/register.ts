import { registerSW } from 'virtual:pwa-register';
import { createStore } from '../state/store';

/** `apply` is set when a new version has been downloaded. */
export const update = createStore<{ apply: (() => void) | null }>({ apply: null });

export function registerServiceWorker(): void {
  const activate = registerSW({
    onNeedRefresh: () => update.set(() => ({ apply: () => void activate(true) })),
  });
}

export function needsInstallHint(): boolean {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}
