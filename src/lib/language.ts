import { useSyncExternalStore } from 'react';
import { isLocale, type Locale } from '../../shared/locales';

/** The language before anybody has signed in: the last one used on this device, and English on a new one. */
const listeners = new Set<() => void>();

function read(): Locale {
  try {
    const saved = localStorage.getItem('language');
    return isLocale(saved) ? saved : 'en';
  } catch {
    return 'en';
  }
}

let language = read();
/** Picked by hand on this page, so it goes on into the account that is opened next */
let picked = false;

export function keepLanguage(next: string) {
  if (!isLocale(next) || next === language) return;
  language = next;
  try {
    localStorage.setItem('language', next);
  } catch {
    // Private mode: the choice lasts until the page is closed.
  }
  listeners.forEach((listener) => listener());
}

export function pickLanguage(next: Locale) {
  picked = true;
  keepLanguage(next);
}

/** The language picked by hand before signing in, told once. */
export function takePicked(): Locale | null {
  const own = picked ? language : null;
  picked = false;
  return own;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const useLanguage = () => useSyncExternalStore(subscribe, () => language);
