/** All tools, in toolbar order. To add a tool: implement ToolDefinition and list it here. */
import { argb } from '../model/color';
import { partialEraser, strokeEraser } from './eraser';
import { inkTool } from './inkTool';
import { lasso } from './lasso';
import { laser } from './laser';
import type { ToolDefinition } from './types';

export const TOOLS: readonly ToolDefinition[] = [
  inkTool({
    id: 'PEN',
    title: 'Перо',
    icon: 'M4 20l1.5-5L16 4.5a2.1 2.1 0 0 1 3 3L8.500 18zM14 6.500l3 3',
    defaultStyle: { color: argb(255, 0, 0, 0), width: 3 },
    widthRange: [1, 14],
  }),
  inkTool({
    id: 'BALLPOINT',
    title: 'Ручка',
    icon: 'M5 19l2-6 9-9 4 4-9 9zM5 19l3-1M15 5l4 4M3 21l2-2',
    defaultStyle: { color: argb(255, 0, 122, 255), width: 2.5 },
    widthRange: [1, 14],
  }),
  inkTool({
    id: 'PENCIL',
    title: 'Карандаш',
    icon: 'M4 20l1-4L16 5l3 3L8 19zM5 16l3 3M13 8l3 3',
    defaultStyle: { color: argb(255, 58, 58, 60), width: 2.5 },
    widthRange: [1, 14],
  }),
  inkTool({
    id: 'HIGHLIGHTER',
    title: 'Маркер',
    icon: 'M9 14l-3 3v2h4l2-2M9 14l7-9 4 4-8 8zM4 22h16',
    defaultStyle: { color: argb(102, 255, 204, 0), width: 6 },
    widthRange: [2, 20],
  }),
  strokeEraser,
  partialEraser,
  lasso,
  laser,
];

export const toolById = (id: string): ToolDefinition => TOOLS.find((t) => t.id === id) ?? TOOLS[0]!;
