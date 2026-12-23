/** Floating panels of the editor. To add one: write a component taking EditorContext and list it here. */
import type { FunctionComponent } from 'preact';
import { BrushPanel } from './BrushPanel';
import { PageStrip } from './PageStrip';
import { LecturePanel } from './LecturePanel';
import type { EditorContext } from './context';
import { PdfMarks } from './PdfMarks';
import { PdfPane } from './PdfPane';
import { SendSheet } from './SendSheet';
import { TopBar } from './TopBar';
import { Minimap } from './Minimap';
import { RadialMenu } from './RadialMenu';
import { SelectionPanel } from './SelectionPanel';

export const PANELS: readonly { id: string; component: FunctionComponent<EditorContext> }[] = [
  { id: 'marks', component: PdfMarks },
  { id: 'top', component: TopBar },
  { id: 'brush', component: BrushPanel },
  { id: 'minimap', component: Minimap },
  { id: 'selection', component: SelectionPanel },
  { id: 'radial', component: RadialMenu },
  { id: 'pdf', component: PdfPane },
  { id: 'send', component: SendSheet },
  { id: 'pages', component: PageStrip },
  { id: 'lecture', component: LecturePanel },
];
