/** Which notebook has the send dialog / the side PDF open. */
import { createStore } from '../../state/store';

export const docUi = createStore<{ readonly sendFor: string | null; readonly pdfFor: string | null }>({ sendFor: null, pdfFor: null });
