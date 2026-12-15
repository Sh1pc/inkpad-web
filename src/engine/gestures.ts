/** Finger gestures: one or more fingers pan and pinch; a quick two/three-finger tap means undo/redo. */
export interface GestureStep {
  readonly dx: number;
  readonly dy: number;
  readonly zoom: number;
  readonly focusX: number;
  readonly focusY: number;
}

export type TapAction = 'undo' | 'redo' | null;

const TAP_MS = 300;
const TAP_SLOP = 14;

export class Gestures {
  private fingers = new Map<number, { x: number; y: number; startX: number; startY: number }>();
  private startedAt = 0;
  private most = 0;
  private moved = false;

  get active(): boolean {
    return this.fingers.size > 0;
  }

  down(id: number, x: number, y: number, time: number): void {
    if (this.fingers.size === 0) {
      this.startedAt = time;
      this.most = 0;
      this.moved = false;
    }
    this.fingers.set(id, { x, y, startX: x, startY: y });
    this.most = Math.max(this.most, this.fingers.size);
  }

  move(id: number, x: number, y: number): GestureStep | null {
    const f = this.fingers.get(id);
    if (!f) return null;
    const before = this.shape();
    this.fingers.set(id, { ...f, x, y });
    if (Math.hypot(x - f.startX, y - f.startY) > TAP_SLOP) this.moved = true;
    const after = this.shape();
    const zoom = before.spread > 10 && after.spread > 10 ? after.spread / before.spread : 1;
    return { dx: after.x - before.x, dy: after.y - before.y, zoom, focusX: after.x, focusY: after.y };
  }

  up(id: number, time: number): TapAction {
    if (!this.fingers.delete(id) || this.fingers.size > 0) return null;
    if (this.moved || time - this.startedAt > TAP_MS) return null;
    return this.most === 2 ? 'undo' : this.most === 3 ? 'redo' : null;
  }

  reset(): void {
    this.fingers.clear();
  }

  private shape(): { x: number; y: number; spread: number } {
    const all = [...this.fingers.values()];
    const x = all.reduce((s, f) => s + f.x, 0) / all.length;
    const y = all.reduce((s, f) => s + f.y, 0) / all.length;
    return { x, y, spread: all.reduce((s, f) => s + Math.hypot(f.x - x, f.y - y), 0) / all.length };
  }
}

/** Wider contacts are a palm, not a finger (CSS px). */
export const MAX_FINGERTIP = 70;
/** A touch this soon after the pen lifted is the writing hand settling, not a gesture. */
export const PALM_AFTER_PEN_MS = 400;

/** True when a new touch must not pan, zoom or draw. `sincePen` = ms since the pen last touched or left the screen. */
export function isPalmTouch(contact: number, sincePen: number | null): boolean {
  return contact >= MAX_FINGERTIP || (sincePen !== null && sincePen < PALM_AFTER_PEN_MS);
}
