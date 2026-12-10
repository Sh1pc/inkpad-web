import type { CanvasEngine } from '../../engine/engine';
import type { DocumentSession } from '../../history/session';

/** Everything a panel receives. */
export interface EditorContext {
  readonly session: DocumentSession;
  readonly engine: CanvasEngine | null;
  /** current zoom, 1 = 100% */
  readonly zoom: number;
  readonly dark: boolean;
  close(): void;
}
