import { useEffect, useState } from 'preact/hooks';
import { Editor } from './editor/Editor';
import { Library } from './library/Library';
import { SettingsScreen } from './settings/SettingsScreen';
import { useDarkTheme } from './theme';

type Route = { name: 'library' } | { name: 'note'; id: string } | { name: 'settings' };

function readRoute(): Route {
  if (location.hash === '#/settings') return { name: 'settings' };
  const id = /^#\/n\/([\w-]+)$/.exec(location.hash)?.[1];
  return id ? { name: 'note', id } : { name: 'library' };
}

export function App() {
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
    return <SettingsScreen onBack={() => (location.hash = '')} />;
  }
  return <Library dark={dark} open={(n) => (location.hash = `#/n/${n}`)} openSettings={() => (location.hash = '#/settings')} />;
}
