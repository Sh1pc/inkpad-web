/** Pen or finger held still: fires once unless it moves away from where it touched down. */
export const LONG_PRESS_MS = 450;
/** Hand tremor that still counts as holding still, CSS px. */
const SLOP = 10;

export class LongPress {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private x = 0;
  private y = 0;

  start(x: number, y: number, fire: () => void): void {
    this.cancel();
    this.x = x;
    this.y = y;
    this.timer = setTimeout(() => {
      this.timer = null;
      fire();
    }, LONG_PRESS_MS);
  }

  move(x: number, y: number): void {
    if (Math.hypot(x - this.x, y - this.y) > SLOP) this.cancel();
  }

  get waiting(): boolean {
    return this.timer !== null;
  }

  cancel(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
