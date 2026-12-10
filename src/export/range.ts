/** Page ranges and file names. Port of share/PageRange.kt. */
const ALL_WORDS = new Set(['все', 'all', '*']);

/** Parses "1-3, 5" (1-based) into sorted unique 0-based indices; throws with a message for the user. */
export function parsePageRange(text: string, pageCount: number): number[] {
  const t = text.trim().toLowerCase();
  const all = Array.from({ length: pageCount }, (_, i) => i);
  if (ALL_WORDS.has(t)) return all;
  const parts = t.split(/[,;]/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) throw new Error('Не указаны страницы');
  return [...new Set(parts.flatMap((p) => parsePart(p, pageCount)))].sort((a, b) => a - b);
}

function parsePart(part: string, pageCount: number): number[] {
  const bounds = part.split(/[-–]/).map((b) => b.trim());
  if (bounds.length > 2 || !bounds.every((b) => /^\d+$/.test(b))) throw new Error(`Не понял «${part}»`);
  const from = Number(bounds[0]);
  const to = Number(bounds[bounds.length - 1]);
  if (from < 1 || to > pageCount || from > to) throw new Error(`Страницы ${part} нет: всего ${pageCount}`);
  return Array.from({ length: to - from + 1 }, (_, i) => from - 1 + i);
}

export const safeFileName = (title: string): string =>
  title.trim().replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'inkpad';

/** "Title 2026-12-10" (local date). */
export function datedFileName(title: string, millis: number): string {
  const d = new Date(millis);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${safeFileName(title)} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
