/** Colours are signed 32-bit ARGB integers, as in Android. */
export const argb = (a: number, r: number, g: number, b: number): number => ((a << 24) | (r << 16) | (g << 8) | b) | 0;

export const alphaOf = (c: number): number => (c >>> 24) / 255;
export const rgbOf = (c: number): number => c & 0xffffff;
export const withRgb = (c: number, rgb: number): number => ((c & 0xff000000) | (rgb & 0xffffff)) | 0;
export const withAlpha = (c: number, alpha: number): number =>
  ((Math.round(Math.min(1, Math.max(0, alpha)) * 255) << 24) | (c & 0xffffff)) | 0;

export const cssRgb = (c: number): string => '#' + rgbOf(c).toString(16).padStart(6, '0');
export const cssColor = (c: number): string =>
  `rgba(${(c >>> 16) & 255},${(c >>> 8) & 255},${c & 255},${+alphaOf(c).toFixed(4)})`;

export const COVER_COLORS: readonly number[] = [
  0xff007aff, 0xff34c759, 0xffff9500, 0xffff2d55, 0xffaf52de, 0xff5ac8fa, 0xff8e8e93, 0xff1c1c1e,
].map((c) => c | 0);

export const PEN_PALETTE: readonly number[] = [
  0xff000000, 0xff007aff, 0xffff3b30, 0xff34c759, 0xffff9500, 0xffaf52de, 0xff8e8e93, 0xffffcc00,
].map((c) => c | 0);
