/** Data model. Mirrors the Android app (document/Notebook.kt, document/format, ink/) — keep names and order. */

/** Order matters: the .inkp format stores the index. */
export const TOOL_TYPES = ['PEN', 'BALLPOINT', 'HIGHLIGHTER', 'PENCIL'] as const;
export type ToolType = (typeof TOOL_TYPES)[number];

/** Order matters: the .inkp format stores the index. */
export const PAPER_TEMPLATES = ['BLANK', 'LINED', 'GRID', 'DOTS', 'MILLIMETER', 'CORNELL'] as const;
export type PaperTemplate = (typeof PAPER_TEMPLATES)[number];

/** A4 at 150 dpi. */
export const PAGE_WIDTH = 1240;
export const PAGE_HEIGHT = 1754;

/** pressure 0..1; tilt = radians from vertical (0..PI/2); orientation radians (-PI..PI); t in ms. */
export interface InkPoint {
  readonly x: number;
  readonly y: number;
  readonly pressure: number;
  readonly tilt: number;
  readonly orientation: number;
  readonly t: number;
}

/** Immutable. `id` is a decimal int64 kept as a string. `color` is signed 32-bit ARGB. */
export interface Stroke {
  readonly id: string;
  readonly tool: ToolType;
  readonly color: number;
  readonly baseWidth: number;
  readonly points: readonly InkPoint[];
}

export interface BackgroundRef {
  readonly pdfFile: string | null;
  readonly pdfPageIndex: number | null;
  readonly imageFile: string | null;
}

/** width/height 0 = infinite canvas. */
export interface Page {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly template: PaperTemplate;
  readonly strokes: readonly Stroke[];
  readonly background: BackgroundRef | null;
}

export interface Recording {
  readonly id: string;
  readonly file: string;
  readonly startedAt: number;
  readonly durationMs: number;
  /** stroke id → ms into the recording */
  readonly marks: Readonly<Record<string, number>>;
  readonly recovered?: boolean;
}

export interface PdfLink {
  readonly id: string;
  readonly pageId: string;
  readonly x: number;
  readonly y: number;
  readonly pdfPage: number;
  readonly pdfY: number;
  readonly file?: string | null;
  readonly card?: unknown;
}

export interface SidePdf {
  readonly file: string;
  readonly name?: string;
  readonly page?: number;
  readonly offset?: number;
}

export interface LastPlace {
  readonly pageId: string;
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly scale?: number | null;
}

export interface Notebook {
  readonly id: string;
  readonly title: string;
  readonly folderId: string | null;
  readonly coverColor: number;
  readonly template: PaperTemplate;
  readonly pageIds: readonly string[];
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly infinite: boolean;
  readonly pageTitles: Readonly<Record<string, string>>;
  readonly recordings: readonly Recording[];
  readonly sidePdf: string | null;
  readonly pdfLinks: readonly PdfLink[];
  readonly pinned: boolean;
  readonly lockedZoom: number | null;
  readonly lastPlace?: LastPlace | null;
  readonly sidePdfs?: readonly SidePdf[];
}

export interface Folder {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
}

export interface LibraryIndex {
  readonly version: number;
  readonly notebooks: readonly Notebook[];
  readonly folders: readonly Folder[];
}
