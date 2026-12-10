/** Floating panels of the editor. To add one: write a component taking EditorContext and list it here. */
import type { FunctionComponent } from 'preact';
import { BrushPanel } from './BrushPanel';
import { LecturePanel } from './LecturePanel';
import type { EditorContext } from './context';
import { TopBar } from './TopBar';

export const PANELS: readonly { id: string; component: FunctionComponent<EditorContext> }[] = [
  { id: 'top', component: TopBar },
  { id: 'brush', component: BrushPanel },
  { id: 'lecture', component: LecturePanel },
];
