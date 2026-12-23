/** Pages stacked vertically in document space. An infinite notebook is a single page at (0, 0). */
import { isInfinite } from '../model/library';
import type { Page } from '../model/types';

export const PAGE_GAP = 36;

export interface PageLayout {
  readonly infinite: boolean;
  readonly tops: readonly number[];
  readonly width: number;
  readonly height: number;
}

export function layoutPages(pages: readonly Page[]): PageLayout {
  const first = pages[0];
  if (first && isInfinite(first)) return { infinite: true, tops: [0], width: 0, height: 0 };
  const tops: number[] = [];
  let y = 0;
  for (const p of pages) {
    tops.push(y);
    y += p.height + PAGE_GAP;
  }
  return { infinite: false, tops, width: Math.max(0, ...pages.map((p) => p.width)), height: Math.max(0, y - PAGE_GAP) };
}

export function mostVisiblePage(layout: PageLayout, top: number, bottom: number): number {
  let best = pageAt(layout, top);
  let most = 0;
  layout.tops.forEach((pageTop, i) => {
    const end = (layout.tops[i + 1] ?? layout.height + PAGE_GAP) - PAGE_GAP;
    const seen = Math.min(end, bottom) - Math.max(pageTop, top);
    if (seen > most + 1) {
      most = seen;
      best = i;
    }
  });
  return best;
}

/** Index of the page containing document y, or the closest one above. */
export function pageAt(layout: PageLayout, docY: number): number {
  for (let i = layout.tops.length - 1; i >= 0; i--) if (docY >= layout.tops[i]!) return i;
  return 0;
}
