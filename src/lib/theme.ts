import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

export type Theme = 'system' | 'light' | 'dark';

const listeners = new Set<() => void>();
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

function read(): Theme {
  try {
    const saved = localStorage.getItem('theme');
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

let theme = read();

/** public/theme.js does the same before the first paint, so the page never flashes. */
function apply() {
  const dark = theme === 'dark' || (theme === 'system' && systemDark.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0a0a0a' : '#ebebe8');
  listeners.forEach((listener) => listener());
}
systemDark.addEventListener('change', apply);

export function setTheme(next: Theme) {
  theme = next;
  try {
    if (next === 'system') localStorage.removeItem('theme');
    else localStorage.setItem('theme', next);
  } catch {
    // Private mode: the choice lasts until the page is closed.
  }
  apply();
}

/** Switches between light and dark with a short fade of the whole page. */
export function toggleTheme(isDark: boolean) {
  const change = () => setTheme(isDark ? 'light' : 'dark');
  if (!document.startViewTransition) return change();
  document.startViewTransition(() => flushSync(change));
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useTheme() {
  const choice = useSyncExternalStore(subscribe, () => theme);
  const isDark = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === 'dark');
  return { choice, isDark };
}
