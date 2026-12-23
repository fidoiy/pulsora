import { useSyncExternalStore } from 'react';

/** What Chrome on Android sends when the site can be put on the home screen. TypeScript does not know it. */
interface InstallEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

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

const opened = window.matchMedia('(display-mode: standalone)');
/** Only iPhones and iPads have this property. */
export const isApple = 'standalone' in navigator;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  document.addEventListener('fullscreenchange', listener);
  return () => {
    listeners.delete(listener);
    document.removeEventListener('fullscreenchange', listener);
  };
};

/** The app on the home screen: whether it can be put there, and how. */
export function useInstall() {
  useSyncExternalStore(subscribe, () => `${Boolean(offer)}${installed}`);
  return {
    /** Offered on phones and tablets until it is there */
    offered: window.matchMedia('(pointer: coarse)').matches && !installed && !opened.matches && !(navigator as { standalone?: boolean }).standalone,
    isApple,
    /** Asks the phone; false when it cannot be asked, so the person has to be told how */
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

/** Hides the bars of the browser and of the phone. An iPhone does not allow it to sites, only to the app on the home screen. */
export function useFullScreen() {
  const on = useSyncExternalStore(subscribe, () => Boolean(document.fullscreenElement));
  return {
    offered: Boolean(document.fullscreenEnabled) && window.matchMedia('(pointer: coarse)').matches,
    on,
    toggle: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })),
  };
}
