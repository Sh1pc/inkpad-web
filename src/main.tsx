import { render } from 'preact';
import { registerServiceWorker } from './pwa/register';
import { requestPersistence } from './storage/idbStore';
import { App } from './ui/App';
import './ui/styles.css';

registerServiceWorker();
void requestPersistence();
render(<App />, document.getElementById('app')!);
