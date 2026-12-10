import { useEffect, useReducer } from 'preact/hooks';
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
