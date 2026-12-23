import { encodeBody, encodePage } from '../format/pageCodec';
import type { PageEncoder } from './repository';

type Reply = { id: number; bytes?: Uint8Array; error?: string };

/** Encodes in a worker; falls back to the main thread if the worker cannot run. */
export function createWorkerEncoder(): PageEncoder {
  if (typeof Worker === 'undefined') return async (p) => encodePage(p);
  const pending = new Map<number, { resolve(b: Uint8Array): void; reject(e: Error): void; fallback(): void }>();
  let worker: Worker | null = new Worker(new URL('./encoder.worker.ts', import.meta.url), { type: 'module' });
  let next = 0;
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    const job = pending.get(data.id);
    pending.delete(data.id);
    if (data.bytes) job?.resolve(data.bytes);
    else job?.reject(new Error(data.error ?? 'Ошибка сохранения'));
  };
  worker.onerror = () => {
    worker = null;
    pending.forEach((j) => j.fallback());
    pending.clear();
  };
  return (page) =>
    new Promise((resolve, reject) => {
      const fallback = () => {
        try {
          resolve(encodePage(page));
        } catch (error) {
          reject(error as Error);
        }
      };
      if (!worker) return fallback();
      const body = encodeBody(page);
      const id = ++next;
      pending.set(id, { resolve, reject, fallback });
      worker.postMessage({ id, body }, [body.buffer as ArrayBuffer]);
    });
}
