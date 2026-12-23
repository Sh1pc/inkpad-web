import { useEffect, useState } from 'preact/hooks';
import { Editor } from './editor/Editor';
import { Library } from './library/Library';
import { SettingsScreen } from './settings/SettingsScreen';
import { RecoveredNotice } from './RecoveredNotice';
import { SaveBanner } from './SaveBanner';
import { useDarkTheme } from './theme';

type Route = { name: 'library' } | { name: 'note'; id: string } | { name: 'settings'; from: string | null };

function readRoute(): Route {
  const settings = /^#\/settings(?:\/([\w-]+))?$/.exec(location.hash);
  if (settings) return { name: 'settings', from: settings[1] ?? null };
  const id = /^#\/n\/([\w-]+)$/.exec(location.hash)?.[1];
  return id ? { name: 'note', id } : { name: 'library' };
}

export function App() {
  return (
    <>
      <Screen />
      <SaveBanner />
      <RecoveredNotice />
    </>
  );
}

function Screen() {
  const dark = useDarkTheme();
  const [route, setRoute] = useState<Route>(readRoute);
  useEffect(() => {
    const onChange = () => setRoute(readRoute());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  if (route.name === 'note') {
    return <Editor key={route.id} id={route.id} dark={dark} close={() => (location.hash = '')} />;
  }
  if (route.name === 'settings') {
    // back to the notebook it was opened from, or to the library
    return <SettingsScreen onBack={() => (location.hash = route.from ? `#/n/${route.from}` : '')} />;
  }
  return <Library dark={dark} open={(n) => (location.hash = `#/n/${n}`)} openSettings={() => (location.hash = '#/settings')} />;
}
