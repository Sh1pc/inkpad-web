import { prefs } from '../state/services';
import { useStore } from './hooks';
import { useEffect, useState } from 'preact/hooks';

const query = () => matchMedia('(prefers-color-scheme: dark)');

/** Resolves the theme preference and applies it to the page. */
export function useDarkTheme(): boolean {
  const { theme } = useStore(prefs);
  const [system, setSystem] = useState(() => query().matches);
  useEffect(() => {
    const q = query();
    const onChange = () => setSystem(q.matches);
    q.addEventListener('change', onChange);
    return () => q.removeEventListener('change', onChange);
  }, []);
  const dark = theme === 'system' ? system : theme === 'dark';
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111113' : '#ececef');
  }, [dark]);
  return dark;
}

export const toggleTheme = (dark: boolean) => prefs.set((p) => ({ ...p, theme: dark ? 'light' : 'dark' }));
