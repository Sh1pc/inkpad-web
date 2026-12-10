/** Current tool plus a remembered colour/width per tool. Port of ToolSettings.kt (pure functions). */
import { argb, PEN_PALETTE, rgbOf, withAlpha, withRgb } from '../model/color';
import { toolById } from '../tools/registry';
import type { ToolStyle } from '../tools/types';

export interface ToolSettings {
  readonly tool: string;
  readonly previousTool: string;
  readonly styles: Readonly<Record<string, ToolStyle>>;
  readonly favoriteColors: readonly number[];
}

const MAX_RECENTS = 8;

export const defaultToolSettings: ToolSettings = {
  tool: 'PEN',
  previousTool: 'PEN',
  styles: {},
  favoriteColors: PEN_PALETTE.slice(0, 6),
};

export const styleOf = (s: ToolSettings, id = s.tool): ToolStyle => s.styles[id] ?? toolById(id).defaultStyle;

const setStyle = (s: ToolSettings, patch: Partial<ToolStyle>): ToolSettings => ({
  ...s,
  styles: { ...s.styles, [s.tool]: { ...styleOf(s), ...patch } },
});

export const withTool = (s: ToolSettings, tool: string): ToolSettings =>
  tool === s.tool ? s : { ...s, tool, previousTool: s.tool };

/** Sets the RGB of the current tool, keeping opacity. A colour not yet listed is added first. */
export function withColor(s: ToolSettings, color: number): ToolSettings {
  const known = s.favoriteColors.some((c) => rgbOf(c) === rgbOf(color));
  const favoriteColors = known ? s.favoriteColors : [withRgb(argb(255, 0, 0, 0), color), ...s.favoriteColors].slice(0, MAX_RECENTS);
  return { ...setStyle(s, { color: withRgb(styleOf(s).color, color) }), favoriteColors };
}

export const withOpacity = (s: ToolSettings, opacity: number): ToolSettings =>
  setStyle(s, { color: withAlpha(styleOf(s).color, Math.max(0.05, opacity)) });

export const withWidth = (s: ToolSettings, width: number): ToolSettings => setStyle(s, { width });
