/** The canvas stack: finished strokes / live stroke (+ its tip) / overlay. */
import { release } from './tileCache';

/** Safari refuses canvases larger than 16.7 megapixels. */
const MAX_AREA = 16_700_000;

export interface Layers {
  readonly root: HTMLDivElement;
  readonly base: CanvasRenderingContext2D;
  readonly liveGroup: HTMLDivElement;
  readonly live: CanvasRenderingContext2D;
  readonly tip: CanvasRenderingContext2D;
  readonly overlay: CanvasRenderingContext2D;
  /** Resizes all canvases; returns the device pixel ratio in use. */
  resize(width: number, height: number): number;
  dispose(): void;
}

export function createLayers(container: HTMLElement, desynchronized: boolean): Layers {
  const root = document.createElement('div');
  root.className = 'ink-layers';
  const canvases: HTMLCanvasElement[] = [];
  const canvas = (parent: HTMLElement, options?: CanvasRenderingContext2DSettings) => {
    const el = document.createElement('canvas');
    parent.append(el);
    canvases.push(el);
    const ctx = el.getContext('2d', options);
    if (!ctx) throw new Error('Canvas 2D недоступен');
    return ctx;
  };
  const base = canvas(root);
  const liveGroup = document.createElement('div');
  root.append(liveGroup);
  const live = canvas(liveGroup, { desynchronized });
  const tip = canvas(liveGroup, { desynchronized });
  const overlay = canvas(root);
  container.append(root);

  return {
    root,
    base,
    liveGroup,
    live,
    tip,
    overlay,
    resize(width, height) {
      const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_AREA / Math.max(1, width * height)));
      for (const c of canvases) {
        c.width = Math.floor(width * dpr);
        c.height = Math.floor(height * dpr);
        c.style.width = `${width}px`;
        c.style.height = `${height}px`;
      }
      return dpr;
    },
    dispose() {
      canvases.forEach(release);
      root.remove();
    },
  };
}
