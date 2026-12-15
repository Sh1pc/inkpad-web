/** Sessions whose ink could not be saved: the banner and the close warning read this, also after the editor is left. */
import { createStore } from '../state/store';
import type { DocumentSession } from './session';

export const failing = createStore<readonly DocumentSession[]>([]);
