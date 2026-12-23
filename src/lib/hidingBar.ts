import { useEffect } from 'react';

/** So far a finger has to move the page before the bar answers; less is only a finger that trembles. */
const FAR = 12;
/** So close to the top the bar is always there. */
const TOP = 40;

/** Phones: the bar at the bottom goes away while the page is read downwards and comes back on the way up. */
export function useHidingBar(path: string) {
  useEffect(() => {
    let turn = Math.max(window.scrollY, 0);
    let last = turn;
    let away = false;
    const set = (next: boolean) => {
      if (away === next) return;
      away = next;
      document.querySelector('.dock')?.toggleAttribute('data-away', next);
    };
    const scrolled = () => {
      // An iPhone pulls the page past both of its ends and lets it spring back; that is no direction.
      const end = document.documentElement.scrollHeight - window.innerHeight;
      const y = Math.min(Math.max(window.scrollY, 0), Math.max(end, 0));
      // The place where the finger turned round last
      if (away ? y > last : y < last) turn = y;
      last = y;
      if (y < TOP) { turn = y; set(false); }
      else if (!away && y - turn > FAR) { turn = y; set(true); }
      else if (away && turn - y > FAR) { turn = y; set(false); }
    };
    window.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      window.removeEventListener('scroll', scrolled);
      // Another page begins with the bar.
      set(false);
    };
  }, [path]);
}
