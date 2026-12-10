/** State of the radial menu. Updated only when it opens, closes or the hovered item changes. */
import { radialHit, type RadialHit } from '../engine/radialGeometry';
import { createStore } from '../state/store';

export type RadialPhase = 'open' | 'move' | 'release' | 'cancel';

export const RADIAL = { innerR: 34, ringR: 76, outerR: 146, innerCount: 4 } as const;

export interface RadialState {
  /** menu centre in canvas CSS px; null = closed */
  readonly center: readonly [number, number] | null;
  readonly hover: RadialHit | null;
}

export const radialStore = createStore<RadialState>({ center: null, hover: null });

const closed: RadialState = { center: null, hover: null };

/** `outerCount` and `pick` come from the menu component, which knows the items. */
export const radialActions = { outerCount: 8, pick: (_: RadialHit): void => {} };

export function radial(phase: RadialPhase, x: number, y: number): void {
  const { center, hover } = radialStore.get();
  if (phase === 'open') return radialStore.set(() => ({ center: [x, y], hover: null }));
  if (!center) return;
  const hit = radialHit({ ...RADIAL, outerCount: radialActions.outerCount }, x - center[0], y - center[1]);
  if (phase === 'move') {
    if (hit?.outer === hover?.outer && hit?.index === hover?.index) return;
    return radialStore.set((s) => ({ ...s, hover: hit }));
  }
  radialStore.set(() => closed);
  if (phase === 'release' && hit) radialActions.pick(hit);
}
