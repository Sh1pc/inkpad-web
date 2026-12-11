import { createPortal } from 'preact/compat';
import { useEffect, useRef } from 'preact/hooks';
import { clampWheelCenter, WHEEL_INNER, WHEEL_OUTER, wheelSectorAt } from '../../model/wheel';

export interface WheelItem {
  readonly key: string;
  readonly label: string;
  readonly danger?: boolean;
}

interface Props {
  /** the point where the card was held (viewport coordinates); the wheel is moved in from the edges if needed */
  x: number;
  y: number;
  items: readonly WheelItem[];
  onPick(key: string): void;
  onCancel(): void;
}

const HALF = WHEEL_OUTER + 8;
const rad = (deg: number) => (deg * Math.PI) / 180;
const point = (r: number, deg: number): [number, number] => [HALF + r * Math.sin(rad(deg)), HALF - r * Math.cos(rad(deg))];

function sectorPath(index: number, count: number): string {
  const step = 360 / count;
  const a0 = index * step - step / 2 + 1;
  const a1 = a0 + step - 2;
  const [x1, y1] = point(WHEEL_OUTER, a0);
  const [x2, y2] = point(WHEEL_OUTER, a1);
  const [x3, y3] = point(WHEEL_INNER, a1);
  const [x4, y4] = point(WHEEL_INNER, a0);
  const large = step > 180 ? 1 : 0;
  return `M${x1} ${y1} A${WHEEL_OUTER} ${WHEEL_OUTER} 0 ${large} 1 ${x2} ${y2} L${x3} ${y3} A${WHEEL_INNER} ${WHEEL_INNER} 0 ${large} 0 ${x4} ${y4} Z`;
}

/** Centre of the ring for a hold point, kept inside the viewport. */
function centre(p: { x: number; y: number }): [number, number] {
  return clampWheelCenter(p.x, p.y, window.innerWidth, window.innerHeight, HALF);
}

/**
 * Ring of actions that opens while a card is held. Move the pointer onto a sector and lift it to pick;
 * lift in the centre or outside the ring to cancel.
 */
export function HoldWheel(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const hover = useRef(-1);
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const at = (e: PointerEvent) => {
      const [cx, cy] = centre(latest.current);
      return wheelSectorAt(e.clientX - cx, e.clientY - cy, items.length);
    };
    const paintHover = (i: number) => {
      hover.current = i;
      svg.current?.querySelectorAll('.sector').forEach((el, k) => el.classList.toggle('hot', k === i));
    };
    const onMove = (e: PointerEvent) => paintHover(at(e));
    const onUp = (e: PointerEvent) => {
      const i = at(e);
      const item = latest.current.items[i];
      if (item) latest.current.onPick(item.key);
      else latest.current.onCancel();
    };
    const onCancel = () => latest.current.onCancel();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, []);

  const { items } = props;
  const count = items.length;
  const [cx, cy] = centre(props);
  // rendered into <body>: an ancestor with overflow, transform or backdrop-filter would shift a fixed layer
  return createPortal(
    <div class="wheel-layer">
      <svg ref={svg} class="wheel" width={HALF * 2} height={HALF * 2} viewBox={`0 0 ${HALF * 2} ${HALF * 2}`} style={{ left: `${cx - HALF}px`, top: `${cy - HALF}px` }}>
        {items.map((item, i) => {
          const [lx, ly] = point((WHEEL_INNER + WHEEL_OUTER) / 2, i * (360 / count));
          return (
            <g key={item.key}>
              <path class={`sector${item.danger ? ' danger' : ''}`} d={sectorPath(i, count)} />
              <text x={lx} y={ly} text-anchor="middle" dominant-baseline="middle">{item.label}</text>
            </g>
          );
        })}
        <circle cx={HALF} cy={HALF} r={WHEEL_INNER - 4} class="hub" />
        <text x={HALF} y={HALF} text-anchor="middle" dominant-baseline="middle" class="hub-label">Отмена</text>
      </svg>
    </div>,
    document.body,
  );
}
