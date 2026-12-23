import { useEffect, useState } from 'preact/hooks';
import { isRecordingNow } from '../lecture/drafts';
import { formatDuration } from '../lecture/format';
import { repository } from '../state/services';
import './docs.css';

export function RecoveredNotice() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    repository.recoverRecordings(isRecordingNow).then(
      (found) => found.length > 0 && setText(`Восстановлена запись лекции: ${found.map((f) => `«${f.title}», ${formatDuration(f.durationMs)}`).join('; ')}`),
      (error: unknown) => console.error('Recovery failed', error),
    );
  }, []);
  return text && <p class="doc-toast recovered" role="status" onClick={() => setText(null)}>{text}</p>;
}
