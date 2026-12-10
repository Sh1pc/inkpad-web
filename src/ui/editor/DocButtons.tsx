import { IconButton } from '../components';
import { useStore } from '../hooks';
import { docUi } from './docUi';
import '../docs.css';

const PDF_ICON = 'M4 4h16v16H4zM12 4v16M7 9h2M7 13h2';
const SEND_ICON = 'M12 15V4M8 7.500L12 3.500l4 4M6 11H5v9h14v-9h-1';

export function DocButtons({ notebookId }: { notebookId: string }) {
  const { pdfFor } = useStore(docUi);
  const open = pdfFor === notebookId;
  return (
    <>
      <IconButton icon={PDF_ICON} title="PDF рядом с конспектом" selected={open}
        onClick={() => docUi.set((s) => ({ ...s, pdfFor: open ? null : notebookId }))} />
      <IconButton icon={SEND_ICON} title="Отправить" onClick={() => docUi.set((s) => ({ ...s, sendFor: notebookId }))} />
    </>
  );
}
