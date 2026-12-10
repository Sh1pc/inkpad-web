/** Ring of tools around the pen tip with recent colours inside; move towards an item and lift. */
import { useEffect } from 'preact/hooks';
import { radialPosition } from '../../engine/radialGeometry';
import { cssRgb, rgbOf } from '../../model/color';
import { toolSettings } from '../../state/services';
import { styleOf, withColor, withTool } from '../../state/toolSettings';
import { RADIAL, radialActions, radialStore } from '../../tools/radialStore';
import { toolById, TOOLS } from '../../tools/registry';
import { Icon, ICONS } from '../components';
import { useStore } from '../hooks';
import type { EditorContext } from './context';

interface Item {
  /** null = undo */
  readonly tool: string | null;
  readonly label: string;
  readonly icon: string;
}

const items = (): Item[] => [
  ...TOOLS.filter((t) => t.id !== 'ERASER_PARTIAL').map((t) => ({ tool: t.id, label: t.title.split(' (')[0]!, icon: t.icon })),
  { tool: null, label: 'Отменить', icon: ICONS.undo },
];

const at = ([x, y]: [number, number]) => ({ left: `${RADIAL.outerR + x}px`, top: `${RADIAL.outerR + y}px` });

export function RadialMenu({ session }: EditorContext) {
  const { center, hover } = useStore(radialStore);
  const settings = useStore(toolSettings);
  const list = items();
  const colors = settings.favoriteColors.slice(0, RADIAL.innerCount);
  radialActions.outerCount = list.length;

  useEffect(() => {
    radialActions.pick = ({ outer, index }) => {
      if (outer) {
        const item = items()[index];
        if (!item) return;
        if (item.tool === null) session.undo();
        else toolSettings.set((s) => withTool(s, item.tool!));
        return;
      }
      toolSettings.set((s) => {
        const color = s.favoriteColors[index];
        if (color === undefined) return s;
        return withColor(toolById(s.tool).kind === 'ink' ? s : withTool(s, 'PEN'), color);
      });
    };
    return () => {
      radialActions.pick = () => {};
      radialStore.set(() => ({ center: null, hover: null }));
    };
  }, [session]);

  if (!center) return null;
  const hovered = hover?.outer ? list[hover.index]?.label : hover ? 'Цвет' : null;
  return (
    <div class="radial glass" style={{ left: `${center[0] - RADIAL.outerR}px`, top: `${center[1] - RADIAL.outerR}px`, width: `${RADIAL.outerR * 2}px`, height: `${RADIAL.outerR * 2}px` }}>
      <span class="radial-hint" style={at([0, 0])}>{hovered ?? 'Веди и отпусти'}</span>
      {list.map((item, i) => (
        <span key={item.label} style={at(radialPosition((RADIAL.outerR + RADIAL.ringR) / 2, i, list.length))}
          class={`radial-item${hover?.outer && hover.index === i ? ' hover' : item.tool === settings.tool ? ' active' : ''}`}>
          <Icon path={item.icon} />
          <small>{item.label}</small>
        </span>
      ))}
      {colors.map((c, i) => (
        <span key={c} style={{ ...at(radialPosition((RADIAL.ringR + RADIAL.innerR) / 2, i, RADIAL.innerCount)), background: cssRgb(c) }}
          class={`radial-color${hover && !hover.outer && hover.index === i ? ' hover' : rgbOf(c) === rgbOf(styleOf(settings).color) ? ' active' : ''}`} />
      ))}
    </div>
  );
}
