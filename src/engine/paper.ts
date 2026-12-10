/** Paper rulings in page coordinates over `region`. Port of PaperPainter.kt. */
import type { Rect } from '../ink/geometry';
import type { PaperTemplate } from '../model/types';

export const paperColor = (dark: boolean) => (dark ? '#1c1c1e' : '#ffffff');

const palette = (dark: boolean) =>
  dark
    ? { thin: '#34343a', bold: '#6a6a72', dot: '#4a4a50', margin: 'rgba(255,105,97,.6)' }
    : { thin: '#dadadf', bold: '#9a9aa2', dot: '#b4b4ba', margin: '#ff9a9a' };

/** `minStep` = smallest spacing (page units) worth drawing at the current zoom. */
export function drawPaper(
  ctx: CanvasRenderingContext2D,
  template: PaperTemplate,
  r: Rect,
  dark: boolean,
  paged: boolean,
  minStep = 0,
): void {
  const c = palette(dark);
  const step = (base: number) => {
    let s = base;
    while (s < minStep) s *= 2;
    return s;
  };
  const line = (x1: number, y1: number, x2: number, y2: number, color: string, width: number) => {
    ctx.fillStyle = color;
    if (y1 === y2) ctx.fillRect(x1, y1 - width / 2, x2 - x1, width);
    else ctx.fillRect(x1 - width / 2, y1, width, y2 - y1);
  };
  const lines = (s: number, firstY: number, bottom: number) => {
    let y = firstY > 0 ? firstY : Math.floor(r.top / s) * s;
    if (firstY > 0 && r.top > y) y += Math.floor((r.top - y) / s) * s;
    for (; y < bottom; y += s) if (y >= r.top - 2) line(r.left, y, r.right, y, c.thin, 1.2);
  };
  const grid = (s: number, boldEvery: number | null, width: number) => {
    const bold = (v: number) => boldEvery !== null && Math.abs(v % boldEvery) < 0.01;
    for (let x = Math.floor(r.left / s) * s; x <= r.right; x += s)
      line(x, r.top, x, r.bottom, bold(x) ? c.bold : c.thin, bold(x) ? 1.8 : width);
    for (let y = Math.floor(r.top / s) * s; y <= r.bottom; y += s)
      line(r.left, y, r.right, y, bold(y) ? c.bold : c.thin, bold(y) ? 1.8 : width);
  };

  switch (template) {
    case 'BLANK':
      return;
    case 'LINED':
      lines(step(48), paged ? 120 : 0, Math.min(r.bottom, paged ? 1754 - 40 : Infinity));
      if (paged) line(110, r.top, 110, r.bottom, c.margin, 1.5);
      return;
    case 'GRID':
      return grid(step(40), null, 1.2);
    case 'MILLIMETER':
      return grid(step(10), 50, 0.6);
    case 'DOTS': {
      const s = step(40);
      const radius = Math.min(6, Math.max(1.6, s / 22));
      ctx.fillStyle = c.dot;
      ctx.beginPath();
      for (let y = Math.floor(r.top / s) * s; y <= r.bottom + radius; y += s)
        for (let x = Math.floor(r.left / s) * s; x <= r.right + radius; x += s) {
          ctx.moveTo(x + radius, y);
          ctx.arc(x, y, radius, 0, Math.PI * 2);
        }
      ctx.fill();
      return;
    }
    case 'CORNELL': {
      if (!paged) return lines(step(48), 0, r.bottom);
      const h = 1754 - 350;
      lines(48, 120, Math.min(r.bottom, h - 40));
      line(300, 0, 300, h, c.bold, 1.8);
      line(0, h, 1240, h, c.bold, 1.8);
    }
  }
}
