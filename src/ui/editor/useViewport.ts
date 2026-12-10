import { useEffect, useState } from 'preact/hooks';
import type { CanvasEngine } from '../../engine/engine';

/** Re-renders the panel whenever the canvas pans, zooms or resizes. */
export function useViewport(engine: CanvasEngine | null): void {
  const [, setVersion] = useState(0);
  useEffect(() => {
    setVersion((v) => v + 1);
    return engine?.onViewport(() => setVersion((v) => v + 1));
  }, [engine]);
}
