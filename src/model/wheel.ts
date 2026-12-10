/** Geometry of the action wheel opened by holding a library card. Pure, so it can be tested. */

export const WHEEL_INNER = 56;
export const WHEEL_OUTER = 150;

/**
 * Index of the sector under the pointer, or -1 for the centre (cancel) and for points outside the ring.
 * Sector 0 is centred on the top, sectors go clockwise. (dx, dy) is the offset from the wheel centre, y down.
 */
export function wheelSectorAt(dx: number, dy: number, count: number, inner = WHEEL_INNER, outer = WHEEL_OUTER): number {
  if (count <= 0) return -1;
  const r = Math.hypot(dx, dy);
  if (r < inner || r > outer) return -1;
  const step = 360 / count;
  const deg = (((Math.atan2(dx, -dy) * 180) / Math.PI + 360 + step / 2) % 360 + 360) % 360;
  return Math.min(count - 1, Math.floor(deg / step));
}
