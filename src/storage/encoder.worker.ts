/** Page compression off the main thread, so saving never delays the pen. */
import { packBody } from '../format/pageCodec';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<{ id: number; body: Uint8Array }>) => void) | null;
  postMessage(msg: unknown, transfer?: Transferable[]): void;
};

scope.onmessage = ({ data: { id, body } }) => {
  try {
    const bytes = packBody(body);
    scope.postMessage({ id, bytes }, [bytes.buffer as ArrayBuffer]);
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
