import type { FileStore, FileWrite } from './fileStore';

const OBJECTS = 'files';

/** IndexedDB implementation; one transaction per `write` call makes saves atomic. */
export class IdbStore implements FileStore {
  private db: Promise<IDBDatabase> | null = null;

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

  async read(path: string): Promise<Uint8Array | null> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const req = db.transaction(OBJECTS, 'readonly').objectStore(OBJECTS).get(path);
      req.onsuccess = () => resolve((req.result as Uint8Array | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  async write(writes: readonly FileWrite[]): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(OBJECTS, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Сохранение прервано'));
      const store = tx.objectStore(OBJECTS);
      for (const w of writes) w.data ? store.put(w.data, w.path) : store.delete(w.path);
    });
  }

  async list(prefix: string): Promise<string[]> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const range = IDBKeyRange.bound(prefix, prefix + '￿');
      const req = db.transaction(OBJECTS, 'readonly').objectStore(OBJECTS).getAllKeys(range);
      req.onsuccess = () => resolve(req.result as string[]);
      req.onerror = () => reject(req.error);
    });
  }
}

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
