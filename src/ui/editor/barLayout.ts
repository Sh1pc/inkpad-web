/** Which top-bar actions fit inline; the rest go to the "⋯" menu. Pure. Port of splitBarActions (TopToolbar.kt). */
export const SLOT = 44;
export const MORE_SLOT = 44;

/** Number of actions (out of `count`, in priority order) that stay inline in `room` px. */
export function inlineCount(count: number, room: number): number {
  if (count * SLOT <= room) return count;
  return Math.max(0, Math.min(count, Math.floor((room - MORE_SLOT) / SLOT)));
}
