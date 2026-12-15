import type { EditCommand } from '../history/commands';
import type { InkPoint, Page, ToolType } from '../model/types';

export interface ToolStyle {
  /** signed ARGB */
  readonly color: number;
  readonly width: number;
}

/** What a tool may do while the pen is down. All coordinates are page-local. */
export interface ToolEnv {
  readonly page: Page;
  readonly style: ToolStyle;
  readonly dark: boolean;
  /** CSS pixels per page unit */
  readonly scale: number;
  /** Starts the live ink layer; then feed it with `ink.add` / `ink.drawTip`. */
  startInk(tool: ToolType): LiveInkHandle;
  /** Temporarily shows another version of the page (null = the real one). */
  preview(page: Page | null): void;
  /** Applies a change to the document (undoable, autosaved). */
  commit(cmd: EditCommand): void;
  /** Draws on the top layer in page coordinates, replacing what was there; null clears. */
  overlay(draw: ((ctx: CanvasRenderingContext2D) => void) | null): void;
  /** A zigzag drawn over ink erases it (setting). */
  readonly scratchOut?: boolean;
  /** Holding the pen still at the end of a stroke snaps it to a shape (setting; default on). */
  readonly holdToShape?: boolean;
}

export interface LiveInkHandle {
  add(p: InkPoint): void;
  drawTip(predicted: readonly InkPoint[]): void;
}

/** One pen-down … pen-up interaction. */
export interface ToolSession {
  move(points: readonly InkPoint[], predicted: readonly InkPoint[]): void;
  /** Pen lifted (or the system cancelled the pointer): keep the result. */
  end(): void;
  /** The interaction turned out to be a finger gesture: discard. */
  cancel(): void;
  /** Holding still must not open the radial menu (e.g. a selection is being dragged). */
  readonly noLongPress?: boolean;
}

export interface ToolDefinition {
  readonly id: string;
  readonly title: string;
  /** SVG path data, 24×24, stroked */
  readonly icon: string;
  readonly kind: 'ink' | 'eraser' | 'other';
  readonly defaultStyle: ToolStyle;
  /** slider range of the width */
  readonly widthRange: readonly [number, number];
  readonly hasColor: boolean;
  /** false = no width slider */
  readonly hasWidth?: boolean;
  begin(env: ToolEnv, first: InkPoint): ToolSession;
}
