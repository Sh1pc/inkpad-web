/** App-wide singletons. */
import { IdbStore } from '../storage/idbStore';
import { NotebookRepository } from '../storage/repository';
import { Thumbnails } from '../pdf/thumbnails';
import { createWorkerEncoder } from '../storage/workerEncoder';
import { defaultPrefs, type Prefs } from './prefs';
import { createStore } from './store';
import { defaultToolSettings, type ToolSettings } from './toolSettings';

export const repository = new NotebookRepository(new IdbStore(), createWorkerEncoder());
export const thumbnails = new Thumbnails(repository);
export const prefs = createStore<Prefs>(defaultPrefs, 'inkpad.prefs');
export const toolSettings = createStore<ToolSettings>(defaultToolSettings, 'inkpad.tools');
