import { useEffect, useRef } from 'preact/hooks';
import { paintStroke } from '../engine/strokePainter';
import { strokeBounds, union, type Rect } from '../ink/geometry';
import { PAGE_HEIGHT, PAGE_WIDTH, type Page } from '../model/types';

/** What a thumbnail shows: the whole sheet, or the ink's bounds on an infinite canvas. */
export function thumbBox(page: Page): Rect {
  if (page.width > 0 && page.height > 0) return { left: 0, top: 0, right: page.width, bottom: page.height };
  let box: Rect | null = null;
  for (const s of page.strokes) {
    if (s.points.length === 0) continue;
    const b = strokeBounds(s);
    box = box ? union(box, b) : b;
  }
  return box ?? { left: 0, top: 0, right: PAGE_WIDTH, bottom: PAGE_HEIGHT };
}

/** Draws the page's strokes into `canvas`, scaled to fit and centred; the paper behind is CSS. */
export function drawThumb(canvas: HTMLCanvasElement, page: Page): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const box = thumbBox(page);
  const w = Math.max(1, box.right - box.left);
  const h = Math.max(1, box.bottom - box.top);
  const scale = Math.min(canvas.width / w, canvas.height / h);
  const dx = (canvas.width - w * scale) / 2 - box.left * scale;
  const dy = (canvas.height - h * scale) / 2 - box.top * scale;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, dx, dy);
  for (const s of page.strokes) paintStroke(ctx, s, false);
}

/** Miniature of one page on its paper; `page` null shows an empty sheet. */
export function PageThumb({ page }: { page: Page | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (page && canvas.current) drawThumb(canvas.current, page);
  }, [page]);
  return (
    <span class={`thumb${page ? ` paper-${page.template.toLowerCase()}` : ''}`}>
      <canvas ref={canvas} width={240} height={320} />
    </span>
  );
}
