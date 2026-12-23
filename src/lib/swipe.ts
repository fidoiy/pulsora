import { useEffect, useRef, type RefObject } from 'react';

/** Parts of a page that use a sideways finger themselves. */
const OWN = 'dialog, [popover], input:focus, textarea:focus';
/** Charts show their values under a finger that rests a moment first; a quick move opens the page beside. */
const CHARTS = '.chart, .daygrid__scroll';
const REST = 250;

/** The page that comes in from the side while the finger moves: 1 from the right, -1 from the left. */
export interface Beside { path: string; side: 1 | -1; top: number }

interface Options {
  /** The pages in their order */
  pages: string[];
  path: string;
  /** Draws the page beside this one, or takes it away; done when it returns */
  show: (beside: Beside | null) => void;
  /** Opens the page for good and takes away the one beside; done when it returns */
  go: (path: string) => void;
}

/** Something under the finger that can still be scrolled to that side, such as the row of cards. At its end the page goes on. */
function scrollsTo(side: 1 | -1, target: Element, page: Element) {
  for (let one: Element | null = target; one && one !== page; one = one.parentElement) {
    const room = side > 0 ? one.scrollWidth - one.clientWidth - one.scrollLeft : one.scrollLeft;
    if (room > 1 && /auto|scroll/.test(getComputedStyle(one).overflowX)) return true;
  }
  return false;
}

/** What is already on the screen must not come in once more. */
function arrive(element: Element) {
  for (const animation of element.getAnimations({ subtree: true })) {
    if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish();
  }
}

/** The place of a page in the bar: the plus stands between the second and the third. */
export const placeInBar = (at: number) => (at < 2 ? at : at + 1);

/** Phones: a finger moved sideways pulls in the page beside this one. From a name in the bar at the bottom it takes the mark along instead, over the plus too, and opens the page where it is let go. */
export function useSwipe(main: RefObject<HTMLElement | null>, options: Options) {
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    const element = main.current!;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const phone = window.matchMedia('(max-width: 860px)');
    let start: { x: number; y: number; at: number; chart: boolean } | null = null;
    let moving = false;
    let x = 0;
    let beside: Beside | null = null;
    let late: number | undefined;
    /** The bar under the finger, and the page the finger is over */
    let bar: { left: number; slot: number; top: number; links: HTMLElement[] } | null = null;
    let over = 0;
    /** Ends the movement after the finger at once, for a finger that is already back. */
    let settle: (() => void) | null = null;

    const parts = () => [...element.children] as HTMLElement[];
    const place = (to: number) => parts().forEach((part) => { part.style.translate = to ? `${to}px` : ''; });
    /** The mark in the bar goes with the finger; without a place it goes back to its page. */
    const mark = (to?: number) => {
      const line = document.querySelector<HTMLElement>('.dock__mark');
      if (!line) return;
      line.style.transitionProperty = to === undefined ? '' : 'none';
      line.style.setProperty('--at', String(to ?? placeInBar(latest.current.pages.indexOf(latest.current.path))));
    };
    const pageAt = (side: 1 | -1) => {
      const { pages, path } = latest.current;
      return pages[pages.indexOf(path) + side];
    };

    /** A touch is told to the element it began on, even when that is already gone from the page: so the end is never missed. */
    let held: Element | null = null;
    const letGo = () => {
      held?.removeEventListener('touchmove', move as EventListener);
      held?.removeEventListener('touchend', up as EventListener);
      held?.removeEventListener('touchcancel', lost);
      held = null;
    };

    const down = (event: TouchEvent) => {
      const target = event.target as Element;
      // A second finger ends the movement of the first.
      if (held) lost();
      if (!element.contains(target) && !target.closest('.dock')) return;
      settle?.();
      start = null;
      const touch = event.touches[0]!;
      // The edges of the screen belong to "back" of the phone.
      if (event.touches.length > 1 || !phone.matches || !latest.current.pages.includes(latest.current.path)
        || touch.clientX < 24 || touch.clientX > window.innerWidth - 24 || target.closest(OWN)) return;
      start = { x: touch.clientX, y: touch.clientY, at: event.timeStamp, chart: Boolean(target.closest(CHARTS)) };
      moving = false;
      const dock = target.closest('.dock__link')?.closest('.dock');
      const box = dock?.getBoundingClientRect();
      // The bar has a margin of 8 pixels and five places.
      bar = dock && box ? { left: box.left + 8, slot: (box.width - 16) / 5, top: box.top, links: [...dock.querySelectorAll<HTMLElement>('.dock__link')] } : null;
      held = target;
      target.addEventListener('touchmove', move as EventListener, { passive: false });
      target.addEventListener('touchend', up as EventListener);
      target.addEventListener('touchcancel', lost);
    };

    const move = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.touches[0]!;
      if (event.touches.length > 1) return release(false);
      if (!moving) {
        const across = Math.abs(touch.clientX - start.x);
        const along = Math.abs(touch.clientY - start.y);
        if (!bar && along > 8 && along >= across) { start = null; return; }
        if (start.chart && event.timeStamp - start.at > REST) { start = null; return; }
        if (across < 10) return;
        if (!bar && scrollsTo(touch.clientX < start.x ? 1 : -1, event.target as Element, element)) { start = null; return; }
        moving = true;
        // From here on, so the page does not jump by the first ten pixels.
        start = { x: touch.clientX, y: touch.clientY, at: start.at, chart: false };
        element.dataset.sliding = '';
      }
      // The page must not scroll up and down as well.
      if (event.cancelable) event.preventDefault();
      if (bar) {
        const at = Math.min(Math.max((touch.clientX - bar.left) / bar.slot, 0.5), 4.5);
        over = at < 2.5 ? Math.min(Math.floor(at), 1) : Math.max(Math.floor(at), 3) - 1;
        // Far above the bar the finger has changed its mind.
        if (touch.clientY < bar.top - 80) over = -1;
        bar.links.forEach((link, index) => link.toggleAttribute('data-over', index === over));
        return mark(over < 0 ? undefined : at - 0.5);
      }
      x = touch.clientX - start.x;
      if (!x) return;
      const side = x < 0 ? 1 : -1;
      const next = pageAt(side);
      if (beside && beside.side !== side) { latest.current.show(null); beside = null; }
      if (next && !beside && !calm.matches) {
        beside = { path: next, side, top: window.scrollY };
        latest.current.show(beside);
        arrive(element);
      }
      // Without a page at that side it only gives in a little.
      if (!calm.matches) place(next ? x : x * 0.2);
      const at = latest.current.pages.indexOf(latest.current.path);
      if (next && !calm.matches) mark(placeInBar(at) + (placeInBar(at + side) - placeInBar(at)) * Math.min(Math.abs(x) / element.offsetWidth, 1));
    };

    const release = (open: boolean) => {
      start = null;
      if (!moving) return;
      moving = false;
      if (bar) {
        bar.links.forEach((link) => link.removeAttribute('data-over'));
        bar = null;
        delete element.dataset.sliding;
        const chosen = open ? latest.current.pages[over] : undefined;
        if (chosen && chosen !== latest.current.path) latest.current.go(chosen);
        return mark();
      }
      const from = latest.current.path;
      const side = x < 0 ? 1 : -1;
      const next = open ? pageAt(side) : undefined;
      const now = next || pageAt(side) ? x : x * 0.2;
      mark();
      // The mark arrives together with the page.
      if (next) document.querySelector<HTMLElement>('.dock__mark')?.style.setProperty('--at', String(placeInBar(latest.current.pages.indexOf(next))));
      const to = next ? -side * element.offsetWidth : 0;
      const moves = calm.matches ? [] : parts().map((part) => part.animate([{ translate: `${now}px` }, { translate: `${to}px` }], { duration: next ? 260 : 220, easing: 'cubic-bezier(.23, 1, .32, 1)', fill: 'forwards' }));
      const end = () => {
        if (settle !== end) return;
        settle = null;
        window.clearTimeout(late);
        beside = null;
        x = 0;
        // Another page may have been opened with the bar meanwhile.
        if (next && latest.current.path === from) latest.current.go(next);
        else latest.current.show(null);
        moves.forEach((animation) => animation.cancel());
        place(0);
        delete element.dataset.sliding;
        if (next) arrive(element);
      };
      settle = end;
      if (!moves[0]) return end();
      moves[0].onfinish = end;
      // A browser may stop animations, such as when the screen goes dark: the page never stays halfway.
      late = window.setTimeout(end, 500);
    };

    const up = (event: TouchEvent) => {
      letGo();
      if (!start) return;
      if (bar) return release(over >= 0);
      const speed = Math.abs(x) / Math.max(event.timeStamp - start.at, 1);
      release(Math.abs(x) > element.offsetWidth * 0.22 || (speed > 0.12 && Math.abs(x) > 24));
    };
    const lost = () => {
      letGo();
      release(false);
    };

    document.addEventListener('touchstart', down, { passive: true });
    return () => {
      document.removeEventListener('touchstart', down);
      letGo();
      window.clearTimeout(late);
    };
  }, [main]);
}
