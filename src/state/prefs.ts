export interface Prefs {
  readonly theme: 'system' | 'light' | 'dark';
  /** one finger draws; two fingers still scroll and zoom */
  readonly fingerDraw: boolean;
  readonly predict: boolean;
  readonly desynchronized: boolean;
  /** editor: top bar visible (Android: toolbarVisible) */
  readonly toolbarVisible: boolean;
  /** editor: brush panel floats over the canvas instead of being pinned to the left edge */
  readonly floatingRail: boolean;
  /** new infinite canvases get a grid (true) or dots (false) */
  readonly canvasGrid: boolean;
  /** a zigzag drawn over ink erases it */
  readonly scratchOut: boolean;
  /** side of the PDF opened next to the notes */
  readonly pdfSide: 'left' | 'right';
  /** side of the PDF in portrait: above or below the notes */
  readonly pdfSidePortrait: 'top' | 'bottom';
  /** share of the screen taken by the PDF, separately for each orientation */
  readonly pdfSplit: number;
  readonly pdfSplitPortrait: number;
  /** hold the pen still at the end of a stroke to snap it to a shape */
  readonly holdToShape: boolean;
  /** holding a card or the pen opens the radial menu */
  readonly radialMenu: boolean;
  /** editor: mini-map of the whole canvas */
  readonly minimap: boolean;
  /** which corner the mini-map sits in; top right keeps it away from the writing hand */
  readonly minimapCorner: 'tl' | 'tr' | 'bl' | 'br';
  /** editor: gesture hint line at the bottom */
  readonly gestureHint: boolean;
  /** narrow screens: the page strip is unfolded */
  readonly pageStripOpen: boolean;
}

export const defaultPrefs: Prefs = {
  theme: 'system',
  fingerDraw: false,
  predict: true,
  desynchronized: true,
  toolbarVisible: true,
  floatingRail: false,
  canvasGrid: false,
  scratchOut: true,
  pdfSide: 'left',
  pdfSidePortrait: 'top',
  pdfSplit: 0.42,
  pdfSplitPortrait: 0.4,
  holdToShape: true,
  radialMenu: true,
  minimap: true,
  minimapCorner: 'tr',
  gestureHint: false,
  pageStripOpen: false,
};
