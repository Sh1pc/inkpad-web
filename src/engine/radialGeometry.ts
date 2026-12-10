/** Radial menu: dead centre, inner ring (colours), outer ring (tools). Index 0 is at the top, clockwise. Port of RadialGeometry.kt. */
export interface RadialGeometry {
  readonly innerR: number;
  readonly ringR: number;
  readonly outerR: number;
  readonly outerCount: number;
  readonly innerCount: number;
}

export interface RadialHit {
  readonly outer: boolean;
  readonly index: number;
}

/** (dx, dy) from the menu centre. Selection is by direction, so going past the ring still counts. */
export function radialHit(g: RadialGeometry, dx: number, dy: number): RadialHit | null {
  const r = Math.hypot(dx, dy);
  if (r < g.innerR) return null;
  const outer = r >= g.ringR;
  const n = outer ? g.outerCount : g.innerCount;
  if (n <= 0) return null;
  const angle = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI);
  return { outer, index: Math.round(angle / ((2 * Math.PI) / n)) % n };
}

/** Position of an item's centre relative to the menu centre. */
export function radialPosition(radius: number, index: number, count: number): [number, number] {
  const a = (2 * Math.PI * index) / count;
  return [radius * Math.sin(a), -radius * Math.cos(a)];
}
