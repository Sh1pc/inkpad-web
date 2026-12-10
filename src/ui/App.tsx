import { useEffect, useState } from 'preact/hooks';
import { Editor } from './editor/Editor';
import { Library } from './library/Library';
import { useDarkTheme } from './theme';

const notebookFromHash = () => /^#\/n\/([\w-]+)$/.exec(location.hash)?.[1] ?? null;

export function App() {
  const dark = useDarkTheme();
  const [id, setId] = useState(notebookFromHash);
  useEffect(() => {
    const onChange = () => setId(notebookFromHash());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return id ? (
    <Editor key={id} id={id} dark={dark} close={() => (location.hash = '')} />
  ) : (
    <Library dark={dark} open={(n) => (location.hash = `#/n/${n}`)} />
  );
}
