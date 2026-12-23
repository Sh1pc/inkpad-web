import type { FileStore, FileWrite } from './fileStore';

const OBJECTS = 'files';
const LOCK_WAIT = 4000;

/** IndexedDB implementation; one transaction per `write` call makes saves atomic. */
export class IdbStore implements FileStore {
  private db: Promise<IDBDatabase> | null = null;
  private channel: BroadcastChannel | null = null;

  constructor(private readonly name = 'inkpad') {}

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(this.name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(OBJECTS);
      req.onsuccess = () => {
        const db = req.result;
        // Safari may drop the connection while the app is in the background.
        db.onclose = () => (this.db = null);
        db.onversionchange = () => {
          db.close();
          this.db = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        this.db = null;
        reject(req.error ?? new Error('Не удалось открыть хранилище'));
      };
    });
    return this.db;
  }

  private async transaction<T>(mode: IDBTransactionMode, run: (tx: IDBTransaction, resolve: (value: T) => void) => void): Promise<T> {
    const attempt = (db: IDBDatabase) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(OBJECTS, mode);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Сохранение прервано'));
        run(tx, resolve);
      });
    const db = await this.open();
    try {
      return await attempt(db);
    } catch (error) {
      if (!isLostConnection(error)) throw error;
      this.forget(db);
      return attempt(await this.open());
    }
  }

  private forget(db: IDBDatabase): void {
    db.close();
    this.db = null;
  }

  read(path: string): Promise<Uint8Array | null> {
    return this.transaction('readonly', (tx, resolve) => {
      const req = tx.objectStore(OBJECTS).get(path);
      req.onsuccess = () => resolve((req.result as Uint8Array | undefined) ?? null);
    });
  }

  async write(writes: readonly FileWrite[]): Promise<void> {
    await this.transaction<void>('readwrite', (tx, resolve) => {
      tx.oncomplete = () => resolve();
      const store = tx.objectStore(OBJECTS);
      for (const w of writes) w.data ? store.put(w.data, w.path) : store.delete(w.path);
    });
    this.channel?.postMessage(null);
  }

  list(prefix: string): Promise<string[]> {
    return this.transaction('readonly', (tx, resolve) => {
      const req = tx.objectStore(OBJECTS).getAllKeys(IDBKeyRange.bound(prefix, prefix + '\uffff'));
      req.onsuccess = () => resolve(req.result as string[]);
    });
  }

  async exclusive<T>(run: () => Promise<T>): Promise<T> {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    if (!locks) return run();
    const wait = new AbortController();
    const timer = setTimeout(() => wait.abort(), LOCK_WAIT);
    let entered = false;
    try {
      return await locks.request(`inkpad-${this.name}`, { signal: wait.signal }, () => {
        entered = true;
        clearTimeout(timer);
        return run();
      });
    } catch (error) {
      if (entered || !wait.signal.aborted) throw error;
      return run();
    } finally {
      clearTimeout(timer);
    }
  }

  onExternalWrite(listener: () => void): void {
    if (typeof BroadcastChannel === 'undefined') return;
    this.channel ??= new BroadcastChannel(`inkpad-${this.name}`);
    this.channel.onmessage = listener;
  }
}

const isLostConnection = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'InvalidStateError' || error.name === 'UnknownError');

/** Asks the browser not to evict our data. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch (error) {
    console.warn('storage.persist failed', error);
    return false;
  }
}
