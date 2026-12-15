/** Left panel: width, opacity and colours of the current tool. */
import { alphaOf, cssRgb, rgbOf } from '../../model/color';
import { prefs, toolSettings } from '../../state/services';
import { styleOf, withColor, withOpacity, withWidth } from '../../state/toolSettings';
import { toolById } from '../../tools/registry';
import { useStore } from '../hooks';
import { ScratchToggle } from './ScratchToggle';

export function BrushPanel() {
  const s = useStore(toolSettings);
  const { floatingRail } = useStore(prefs);
  const tool = toolById(s.tool);
  const style = styleOf(s);
  const [min, max] = tool.widthRange;
  if (tool.hasWidth === false && !tool.hasColor) return null;
  return (
    <aside class={`brush-panel glass${floatingRail ? ' floating' : ' pinned'}`}>
      <label>
        <small>Размер</small>
        <input type="range" min={min} max={max} step={0.5} value={style.width}
          onInput={(e) => toolSettings.set((v) => withWidth(v, Number(e.currentTarget.value)))} />
        <small>{style.width}</small>
      </label>
      {tool.kind === 'ink' && <ScratchToggle />}
      {tool.hasColor && (
        <>
          <label>
            <small>Непрозр.</small>
            <input type="range" min={0.05} max={1} step={0.05} value={alphaOf(style.color)}
              onInput={(e) => toolSettings.set((v) => withOpacity(v, Number(e.currentTarget.value)))} />
            <small>{Math.round(alphaOf(style.color) * 100)}%</small>
          </label>
          <div class="swatches">
            {s.favoriteColors.map((c) => (
              <button key={c} class={`swatch${rgbOf(c) === rgbOf(style.color) ? ' selected' : ''}`} style={{ background: cssRgb(c) }}
                aria-label={`Цвет ${cssRgb(c)}`} onClick={() => toolSettings.set((v) => withColor(v, c))} />
            ))}
            <input type="color" class="swatch picker" aria-label="Другой цвет" value={cssRgb(style.color)}
              onChange={(e) => toolSettings.set((v) => withColor(v, parseInt(e.currentTarget.value.slice(1), 16)))} />
          </div>
        </>
      )}
    </aside>
  );
}
