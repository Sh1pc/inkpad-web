/** PointerEvent → InkPoint (Android conventions). */
import type { InkPoint } from '../model/types';
import { toDoc, type Viewport } from './viewport';

export interface PointerFrame {
  /** canvas position on screen, cached for the whole stroke */
  readonly left: number;
  readonly top: number;
  readonly viewport: Viewport;
  readonly pageTop: number;
}

/** Safari's altitude is measured from the screen plane, Android's tilt from the vertical. */
export const tiltFromAltitude = (altitude: number): number => Math.min(Math.PI / 2, Math.max(0, Math.PI / 2 - altitude));

/** Web azimuth 0 = pointing right; Android orientation 0 = pointing up, clockwise. */
export function orientationFromAzimuth(azimuth: number): number {
  const a = azimuth + Math.PI / 2;
  return a > Math.PI ? a - 2 * Math.PI : a;
}

export function toInkPoint(e: PointerEvent, f: PointerFrame): InkPoint {
  const [x, y] = toDoc(f.viewport, e.clientX - f.left, e.clientY - f.top);
  const pen = e.pointerType === 'pen';
  const { altitudeAngle, azimuthAngle } = e as PointerEvent & { altitudeAngle?: number; azimuthAngle?: number };
  return {
    x,
    y: y - f.pageTop,
    pressure: pen ? e.pressure : 0.5,
    tilt: pen && altitudeAngle !== undefined ? tiltFromAltitude(altitudeAngle) : 0,
    orientation: pen && azimuthAngle !== undefined ? orientationFromAzimuth(azimuthAngle) : 0,
    t: Math.round(performance.timeOrigin + e.timeStamp),
  };
}
