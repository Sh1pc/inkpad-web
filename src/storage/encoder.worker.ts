/** Page compression off the main thread, so saving never delays the pen. */
import { encodePage } from '../format/pageCodec';
import type { Page } from '../model/types';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<{ id: number; page: Page }>) => void) | null;
  postMessage(msg: unknown, transfer?: Transferable[]): void;
};

scope.onmessage = ({ data: { id, page } }) => {
  try {
    const bytes = encodePage(page);
    scope.postMessage({ id, bytes }, [bytes.buffer as ArrayBuffer]);
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
