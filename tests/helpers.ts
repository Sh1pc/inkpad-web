import type { InkPoint, Stroke } from '../src/model/types';

export const point = (x: number, y: number, pressure = 0.5, tilt = 0): InkPoint => ({ x, y, pressure, tilt, orientation: 0, t: 1000 });

export const stroke = (id: string, points: InkPoint[] = [point(0, 0), point(10, 0)]): Stroke => ({
  id,
  tool: 'PEN',
  color: 0xff000000 | 0,
  baseWidth: 3,
  points,
});
