import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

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
  /** On a page outside that order, like the settings and what opens from them: the page a finger moved to the right leads back to */
  back?: string;
  /** The page beside this one that is already drawn */
  beside: Beside | null;
  /** Draws the page beside this one, or takes it away: at once, or when there is time between the frames */
  show: (beside: Beside | null, now: boolean) => void;
  /** The finger has let go and this page is on its way in: its title can come already */
  coming: (path: string) => void;
  /** Opens the page for good and takes away the one beside; done when it returns */
  go: (path: string) => void;
}

/** Something under the finger that can still be scrolled to that side, such as the row of cards. At its end the page goes on. */
function scrollsTo(side: 1 | -1, target: Element, page: Element) {
  for (let one: Element | null = target; one && one !== page && one !== document.body; one = one.parentElement) {
    const room = side > 0 ? one.scrollWidth - one.clientWidth - one.scrollLeft : one.scrollLeft;
    if (room > 1 && /auto|scroll/.test(getComputedStyle(one).overflowX)) return true;
  }
  return false;
}

/** What is already on the screen must not come in once more. */
export function arrive(element: Element) {
  for (const animation of element.getAnimations({ subtree: true })) {
    if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish();
  }
}

/** Phones: a finger moved sideways pulls in the page beside this one. It may begin anywhere, also in the empty room under a short page. In the bar at the bottom it lights the icon it is over instead, and opens that page when it is let go. */
export function useSwipe(main: RefObject<HTMLElement | null>, options: Options) {
  const latest = useRef(options);
  latest.current = options;
  /** Puts the page beside in its place as soon as it is drawn, before anybody sees it. */
  const drawn = useRef(() => {});
  useLayoutEffect(() => { if (options.beside) drawn.current(); }, [options.beside]);
  useEffect(() => {
    const element = main.current!;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const phone = window.matchMedia('(max-width: 860px)');
    let start: { x: number; y: number; at: number; chart: boolean } | null = null;
    let moving = false;
    let x = 0;
    let width = 0;
    /** Where the finger was in the last moments, to know its speed when it lets go */
    let trail: { x: number; at: number }[] = [];
    let beside: Beside | null = null;
    let late: number | undefined;
    /** The bar under the finger, and the page the finger is over */
    let bar: { left: number; slot: number; top: number; plus: boolean } | null = null;
    let over = 0;
    /** Ends the movement after the finger at once, for a finger that is already back. */
    let settle: (() => void) | null = null;

    const parts = () => [...element.children] as HTMLElement[];
    const place = (to: number) => parts().forEach((part) => { part.style.transform = to ? `translate3d(${to}px, 0, 0)` : ''; });
    drawn.current = () => {
      if (!beside) return;
      place(x);
      arrive(element);
    };
    /** Lights the icon of a page in the bar before that page is open; without one the open page has the light. */
    const light = (at = -1) => document.querySelectorAll('.dock__link').forEach((link, index) => link.toggleAttribute('data-over', index === at));
    /** The capsule of the bar goes along with the page, as far as the page has come. Without a page it is free and glides to its place. */
    const pull = (next?: string) => {
      const dock = document.querySelector<HTMLElement>('.dock');
      if (!dock) return;
      const { pages, path, back } = latest.current;
      // Outside the order the bar is away, and its capsule already waits at the page to go back to.
      if (back) return;
      // The plus takes the third of the five places.
      const slot = (page: string) => pages.indexOf(page) + (pages.indexOf(page) > 1 ? 1 : 0);
      dock.toggleAttribute('data-pulled', Boolean(next));
      if (next) dock.style.setProperty('--at', String(slot(path) + (slot(next) - slot(path)) * Math.min(Math.abs(x) / width, 1)));
      else dock.style.removeProperty('--at');
    };
    const pageAt = (side: 1 | -1) => {
      const { pages, path, back } = latest.current;
      if (back) return side < 0 ? back : undefined;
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
      settle?.();
      start = null;
      const touch = event.touches[0]!;
      // The edges of the screen belong to "back" of the phone.
      if (event.touches.length > 1 || !phone.matches || !(latest.current.back || latest.current.pages.includes(latest.current.path))
        || touch.clientX < 24 || touch.clientX > window.innerWidth - 24 || target.closest(OWN)) return;
      start = { x: touch.clientX, y: touch.clientY, at: event.timeStamp, chart: Boolean(target.closest(CHARTS)) };
      moving = false;
      const dock = target.closest('.dock');
      const box = dock?.getBoundingClientRect();
      // The bar has a margin of 8 pixels and five places.
      bar = dock && box ? { left: box.left + 8, slot: (box.width - 16) / 5, top: box.top, plus: Boolean(target.closest('.dock__add')) } : null;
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
        // Asked once: asking while the page moves makes the browser measure everything again.
        width = element.offsetWidth;
        trail = [];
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
        const away = touch.clientY < bar.top - 80;
        // From the plus a page opens only when the finger has left it.
        if (away || (bar.plus && at > 2 && at < 3)) over = -1;
        return light(over);
      }
      x = touch.clientX - start.x;
      trail.push({ x, at: event.timeStamp });
      while (trail.length > 2 && event.timeStamp - trail[0]!.at > 80) trail.shift();
      if (!x) return;
      const side = x < 0 ? 1 : -1;
      const next = pageAt(side);
      if (beside && beside.side !== side) { latest.current.show(null, true); beside = null; }
      if (next && !beside && !calm.matches) {
        beside = { path: next, side, top: window.scrollY };
        latest.current.show(beside, false);
      }
      // Without a page at that side it only gives in a little.
      if (!calm.matches) { place(next ? x : x * 0.2); pull(next); }
    };

    const release = (open: boolean, speed = 0) => {
      start = null;
      if (!moving) return;
      moving = false;
      if (bar) {
        bar = null;
        delete element.dataset.sliding;
        const chosen = open ? latest.current.pages[over] : undefined;
        if (chosen && chosen !== latest.current.path) latest.current.go(chosen);
        return light();
      }
      const from = latest.current.path;
      const side = x < 0 ? 1 : -1;
      const next = open ? pageAt(side) : undefined;
      const now = next || pageAt(side) ? x : x * 0.2;
      // A quick finger can let go before the page beside is drawn.
      if (beside && latest.current.beside !== beside) {
        latest.current.show(next ? beside : null, true);
        if (!next) beside = null;
      }
      // The icon and the title change together with the page.
      pull();
      if (next) {
        light(latest.current.pages.indexOf(next));
        latest.current.coming(next);
      }
      const to = next ? -side * width : 0;
      // The page goes on as fast as the finger moved: this curve starts 3.6 times faster than its average.
      const duration = Math.min(Math.max(speed ? (3.6 * Math.abs(to - now)) / speed : 340, 200), 340);
      const moves = calm.matches ? [] : parts().map((part) => part.animate([{ transform: `translate3d(${now}px, 0, 0)` }, { transform: `translate3d(${to}px, 0, 0)` }], { duration, easing: 'cubic-bezier(.22, .8, .3, 1)', fill: 'forwards' }));
      const end = () => {
        if (settle !== end) return;
        settle = null;
        window.clearTimeout(late);
        beside = null;
        x = 0;
        // Another page may have been opened with the bar meanwhile.
        if (next && latest.current.path === from) latest.current.go(next);
        else latest.current.show(null, true);
        light();
        moves.forEach((animation) => animation.cancel());
        place(0);
        delete element.dataset.sliding;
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
      // A finger that rested before it let go has no speed; one that turned back has changed its mind.
      const first = trail[0];
      const last = trail.at(-1);
      const speed = first && last && event.timeStamp - last.at < 80 ? (last.x - first.x) / Math.max(last.at - first.at, 1) : 0;
      const onward = speed * Math.sign(x);
      release(onward > -0.15 && (Math.abs(x) > width * 0.3 || (onward > 0.2 && Math.abs(x) > 24)), Math.max(onward, 0));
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
