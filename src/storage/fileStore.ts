/** Minimal file-like storage with Android's layout: library.json, pages/<id>.inkp, assets/<name>. */
export interface FileWrite {
  readonly path: string;
  /** null deletes the file */
  readonly data: Uint8Array | null;
}

export interface FileStore {
  read(path: string): Promise<Uint8Array | null>;
  /** Applies all writes atomically: either everything is saved or nothing. */
  write(writes: readonly FileWrite[]): Promise<void>;
  list(prefix: string): Promise<string[]>;
  exclusive?<T>(run: () => Promise<T>): Promise<T>;
  onExternalWrite?(listener: () => void): void;
}

export class MemoryStore implements FileStore {
  private files = new Map<string, Uint8Array>();
  async read(path: string) {
    return this.files.get(path) ?? null;
  }
  async write(writes: readonly FileWrite[]) {
    const next = new Map(this.files);
    for (const w of writes) w.data ? next.set(w.path, w.data) : next.delete(w.path);
    this.files = next;
  }
  async list(prefix: string) {
    return [...this.files.keys()].filter((k) => k.startsWith(prefix));
  }
}
