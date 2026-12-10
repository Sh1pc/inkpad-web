/** "Scribble to erase" switch, shown under the pen settings. */
import { prefs } from '../../state/services';
import { IconButton } from '../components';
import { useStore } from '../hooks';

export function ScratchToggle() {
  const { scratchOut } = useStore(prefs);
  return (
    <IconButton icon="M3 8l14-3L5 13l14-3L7 18l13-3" title="Зачеркнуть — стереть" selected={scratchOut}
      onClick={() => prefs.set((p) => ({ ...p, scratchOut: !p.scratchOut }))} />
  );
}
