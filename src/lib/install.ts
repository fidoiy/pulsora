import { useSyncExternalStore } from 'react';

/** What Chrome and Edge send when the site can be installed, on a phone and on a computer. TypeScript does not know it. */
interface InstallEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallWhere = 'apple' | 'other' | 'mac' | 'computer';

let offer: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

// It comes once, soon after the page opens, so it is caught here and kept until the person asks.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  offer = event as InstallEvent;
  tell();
});
window.addEventListener('appinstalled', () => {
  offer = null;
  installed = true;
  tell();
});

const opened = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)');
/** Only iPhones and iPads have this property. */
export const isApple = 'standalone' in navigator;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Opened from the home screen, not in a tab of a browser */
export const isInstalledApp = opened.matches || (navigator as { standalone?: boolean }).standalone === true;

/** A page opened inside another app, like a messenger: Google signs nobody in there. */
export const isInsideApp = /; wv\)|FBAN|FBAV|Instagram/.test(navigator.userAgent) || (isApple && !isInstalledApp && !/Safari\//.test(navigator.userAgent));

// Lets the installed app open without the internet. It keeps only the files of the app (public/sw.js); in a browser it begins once a confirmed person signs in (device.ts).
if (isInstalledApp && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

/** The app on the home screen of a phone or among the programs of a computer: whether it can be put there, and how. */
export function useInstall() {
  useSyncExternalStore(subscribe, () => `${Boolean(offer)}${installed}`);
  return {
    /** Until it is there */
    offered: !installed && !opened.matches && !isInstalledApp,
    /** Every browser has its own way there; Safari on a Mac calls it the Dock. */
    where: (!window.matchMedia('(pointer: coarse)').matches ? (navigator.vendor.startsWith('Apple') ? 'mac' : 'computer') : isApple ? 'apple' : 'other') as InstallWhere,
    /** Asks the device; false when it cannot be asked, so the person has to be told how */
    ask: async () => {
      if (!offer) return false;
      const event = offer;
      // One event asks once.
      offer = null;
      tell();
      await event.prompt();
      return true;
    },
  };
}
