/** Tiny observable value, optionally persisted to localStorage. */
export interface Store<T> {
  get(): T;
  set(change: (value: T) => T): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<T extends object>(initial: T, storageKey?: string): Store<T> {
  let value = initial;
  if (storageKey) {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) value = { ...initial, ...(JSON.parse(saved) as Partial<T>) };
    } catch {
      // private mode or corrupt value: start with defaults
    }
  }
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(change) {
      const next = change(value);
      if (next === value) return;
      value = next;
      if (storageKey) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(value));
        } catch {
          // quota or private mode: settings just won't survive a reload
        }
      }
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
