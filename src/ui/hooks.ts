import { useEffect, useReducer, useState } from 'preact/hooks';
import type { Store } from '../state/store';

/** Re-renders when the source notifies. */
export function useSubscribe(source: { subscribe(l: () => void): () => void } | null): void {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!source) return;
    const off = source.subscribe(() => bump(0));
    bump(0);
    return off;
  }, [source]);
}

export function useStore<T>(store: Store<T>): T {
  useSubscribe(store);
  return store.get();
}

/** Whether a media query matches, kept up to date. */
export function useMedia(query: string): boolean {
  const [matches, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const q = matchMedia(query);
    const on = () => set(q.matches);
    q.addEventListener('change', on);
    on();
    return () => q.removeEventListener('change', on);
  }, [query]);
  return matches;
}
