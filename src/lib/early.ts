import { periodOf, periodRange, toDateString } from '../../shared/dates';
import { api } from './api';

// Not from format.ts: that one needs the session, which starts this file before the rest of it is ready.
const today = () => toDateString(new Date());

/** What the pages of the bar load first, so the one beside is ready when a finger pulls it in. */
export function pathsOf(page: string) {
  const now = today();
  const month = periodOf('month', now);
  const { from, to } = periodRange('month', month);
  return [`/summary?view=month&period=${month}&today=${now}`,
    ...(page === '/' ? ['/transactions?limit=15&transfers=1'] : page === '/stats' ? [] : [`/transactions?${new URLSearchParams({ type: page === '/income' ? 'income' : 'expense', from, to })}`])];
}

/** What the form of a new record offers to add with one press */
export const frequentPath = () => `/frequent?today=${today()}`;

/** An answer asked for this long ago is not used any more. */
const FRESH = 10_000;
let waiting = new Map<string, { at: number; answer: Promise<unknown> }>();

/** Whether somebody is signed in on this device, known before the server says so. Only a guess: the server still decides what it answers. */
const MARK = 'signed-in';
/** Stays after signing out */
const KNOWN = 'been-here';

/** Whether somebody has signed in on this device before. Anybody else gets the window for a new account first. */
export function hasBeenHere() {
  try {
    return Boolean(localStorage.getItem(KNOWN) ?? localStorage.getItem(MARK));
  } catch {
    return false;
  }
}

export function rememberSignedIn(signedIn: boolean) {
  try {
    if (signedIn) {
      localStorage.setItem(MARK, '1');
      localStorage.setItem(KNOWN, '1');
    } else localStorage.removeItem(MARK);
  } catch {
    // Storage is blocked: the app only opens a little slower.
  }
}

/** Asks for the data of the opened page together with the session instead of after it. */
export function startEarly() {
  try {
    if (!localStorage.getItem(MARK)) return;
  } catch {
    return;
  }
  const page = window.location.pathname;
  if (!['/', '/income', '/expenses', '/stats'].includes(page)) return;
  for (const path of ['/categories', '/wallets', ...pathsOf(page)]) {
    waiting.set(path, { at: Date.now(), answer: api(path, { quiet: true }).catch(() => undefined) });
  }
}

/** The answer asked for early, once. It gives undefined when it failed, so it has to be asked for again. */
export function takeEarly(path: string): Promise<unknown> | undefined {
  const early = waiting.get(path);
  waiting.delete(path);
  return early && Date.now() - early.at < FRESH ? early.answer : undefined;
}

/** Nothing of one person may reach another one who signs in here. */
export const dropEarly = () => { waiting = new Map(); };
