import { useEffect, useRef, useState } from 'preact/hooks';
import { paintStroke } from '../engine/strokePainter';
import { release } from '../engine/tileCache';
import { strokeBounds, union, type Rect } from '../ink/geometry';
import { backgroundKey } from '../pdf/pageImages';
import { thumbnails } from '../state/services';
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
export function drawThumb(canvas: HTMLCanvasElement, page: Page, picture: CanvasImageSource | null = null): void {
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
  if (picture) ctx.drawImage(picture, 0, 0, page.width, page.height);
  for (const s of page.strokes) paintStroke(ctx, s, false);
}

const WIDTH = 240;
const HEIGHT = 320;
const REDRAW_DELAY = 1200;

export function useNear(ref: { current: HTMLElement | null }): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver((entries) => setNear(entries.at(-1)!.isIntersecting), { rootMargin: '300px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return near;
}

/** Miniature of one page on its paper; `page` null shows an empty sheet. */
export function PageThumb({ page }: { page: Page | null }) {
  const box = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawn = useRef<Page | null>(null);
  const near = useNear(box);
  const ref = page?.background ?? null;
  const key = ref && backgroundKey(ref);
  const [picture, setPicture] = useState<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const shown = useRef<HTMLCanvasElement | null>(null);
  const background = picture && picture.key === key ? picture.canvas : null;
  useEffect(() => {
    if (!near || !ref || !key) return;
    let alive = true;
    thumbnails.load(ref, () => alive).then(
      (canvas) => alive && canvas && setPicture({ key, canvas }),
      (error: unknown) => console.warn('Thumbnail failed', error),
    );
    return () => void (alive = false);
  }, [near, key]);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    if (!near) {
      release(el);
      drawn.current = null;
      return;
    }
    if (!page || (drawn.current === page && shown.current === background)) return;
    const draw = () => {
      if (el.width !== WIDTH) {
        el.width = WIDTH;
        el.height = HEIGHT;
      }
      drawThumb(el, page, background && background.width > 0 ? background : null);
      drawn.current = page;
      shown.current = background;
    };
    const timer = setTimeout(draw, drawn.current && shown.current === background ? REDRAW_DELAY : 0);
    return () => clearTimeout(timer);
  }, [page, near, background]);
  useEffect(() => () => void (canvas.current && release(canvas.current)), []);
  return (
    <span ref={box} class={`thumb${page ? ` paper-${page.template.toLowerCase()}` : ''}`}>
      <canvas ref={canvas} width={0} height={0} />
    </span>
  );
}
