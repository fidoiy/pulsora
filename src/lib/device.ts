import { useSyncExternalStore } from 'react';
import type { Copy, User } from '../../shared/types';
import { answerFrom, mended, withChanges, type Change } from './copy';
import { ApiError, ask, errorCode } from './request';

/**
 * The app without the internet. A confirmed person who has signed in keeps a copy of their data on the device; from it the app
 * answers itself (copy.ts), and records and transfers made meanwhile wait in a queue that is sent when the server answers again.
 * Signing out deletes all of it.
 */

/** The id of the person whose copy is here. Known at once, before the database opens. */
const MARK = 'kept-for';
const owner = () => {
  try { return localStorage.getItem(MARK); } catch { return null; }
};
const PATIENCE = 8_000;
/** A copy older than this is asked for again when the app opens. */
const OLD = 60_000;
/** How often a server that did not answer is asked again */
const RETRY = 10_000;

type Waiting = Change & { key: number };
type Mode = 'readonly' | 'readwrite';

/* ---------- The database of the browser ---------- */

let database: Promise<IDBDatabase> | undefined;
const open = () => (database ??= new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('pulsora', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('kept');
    request.result.createObjectStore('queue', { keyPath: 'key', autoIncrement: true });
  };
  request.onsuccess = () => {
    request.result.onclose = () => { database = undefined; };
    resolve(request.result);
  };
  request.onerror = () => { database = undefined; reject(request.error); };
}));

/** One transaction: all of it is written, or nothing. */
async function use<T = void>(mode: Mode, work: (kept: IDBObjectStore, queue: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const begin = async () => (await open()).transaction(['kept', 'queue'], mode);
  // Phones close the database of an app that was long in the background.
  const transaction = await begin().catch(() => { database = undefined; return begin(); });
  return new Promise((resolve, reject) => {
    const request = work(transaction.objectStore('kept'), transaction.objectStore('queue'));
    transaction.oncomplete = () => resolve((request ? request.result : undefined) as T);
    transaction.onabort = () => reject(transaction.error);
  });
}
const read = <T>(key: string) => use<T | undefined>('readonly', (kept) => kept.get(key));
const queued = () => use<Waiting[]>('readonly', (_, queue) => queue.getAll());

/** Puts changes the server has accepted into the copy; `key` takes one out of the queue in the same step. */
const accept = (change: Change, key?: number) => use('readwrite', (kept, queue) => {
  const request = kept.get('copy') as IDBRequest<Copy | undefined>;
  request.onsuccess = () => {
    if (request.result) kept.put(withChanges(request.result, [change]), 'copy');
    if (key !== undefined) queue.delete(key);
  };
});

/* ---------- What the app sees ---------- */

let count = 0;
let copied = false;
let refused: Change[] = [];
/** The server did not answer the last time */
let cut = false;
/** Something on the screen came from the copy, so it is asked for again later */
let local = false;
let state = { offline: !navigator.onLine, waiting: 0, refused };
const listeners = new Set<() => void>();
const tell = () => {
  state = { offline: cut || !navigator.onLine, waiting: count, refused };
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const useDevice = () => useSyncExternalStore(subscribe, () => state);

let onSession = (_user: User | null) => {};
/** Told who is signed in each time the connection is back */
export const setSessionHandler = (handler: typeof onSession) => { onSession = handler; };
const returns = new Set<() => void>();
/** Runs after the internet is back and everything was sent, when the pages have to load again */
export const onReturn = (listener: () => void) => {
  returns.add(listener);
  return () => { returns.delete(listener); };
};

async function look() {
  try {
    const [copy, waiting, failed] = await Promise.all([use<number>('readonly', (kept) => kept.count('copy')), use<number>('readonly', (_, queue) => queue.count()), read<Change[]>('refused')]);
    [copied, count, refused] = [copy > 0, waiting, failed ?? []];
  } catch {
    [copied, count, refused] = [false, 0, []];
  }
  tell();
}
const ready = owner() ? look() : Promise.resolve();

// Other windows of the app share the copy and the queue.
let others: BroadcastChannel | undefined;
const changed = () => {
  tell();
  others?.postMessage('');
};

/* ---------- For api.ts ---------- */

/** Whether this person may use the app without the internet */
export async function isKept() {
  if (!owner()) return false;
  await ready;
  return true;
}
export const hasCopy = () => copied;
export const waiting = () => count;
export const canAnswer = (path: string) => copied && /^\/(summary|transactions|categories|wallets|repeats|debts|goals|frequent|me\/rates)(\?|$)/.test(path);

/** The answer of the device, with the changes that wait, or undefined when it has none */
export async function answer(path: string): Promise<unknown> {
  if (!canAnswer(path)) return undefined;
  try {
    const [copy, changes] = await Promise.all([read<Copy>('copy'), queued()]);
    return copy && answerFrom(withChanges(copy, changes), path);
  } catch {
    return undefined;
  }
}

/** Grows with every change, so a copy that was on its way meanwhile is not kept */
let changes = 0;

/** Keeps a change until it can be sent. False when there is no place for it. */
export async function keep(change: Change): Promise<boolean> {
  if (!copied) return false;
  try {
    await use('readwrite', (_, queue) => void queue.add(change));
  } catch {
    return false;
  }
  changes++;
  count++;
  local = true;
  changed();
  if (!cut) retry();
  return true;
}
export function resultOf({ method, path, body }: Change): unknown {
  if (method === 'DELETE') return undefined;
  const id = path.split('/')[2] ?? body?.id;
  return { [path.startsWith('/transfers') ? 'transfer' : 'transaction']: { id } };
}

/** The server has this change; now the copy has it too. */
export async function settle(change: Change) {
  changes++;
  await accept(change).catch(() => {});
}

export function lost() {
  local = true;
  if (cut) return;
  cut = true;
  tell();
}
export function reached() {
  if (cut) void reconnect();
}

/** What cannot wait is asked only after everything that waits was sent. */
export async function sendFirst() {
  if (count) await reconnect();
  if (count) throw new ApiError('network', 0);
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** The copy misses something the server has just changed. */
export function outdated() {
  changes++;
  use('readwrite', (kept) => void kept.put(0, 'keptAt')).catch(() => {});
  soon();
}
function soon() {
  clearTimeout(timer);
  timer = setTimeout(() => void refresh(), 1500);
}
async function refresh() {
  if (count || !owner()) return;
  const before = changes;
  try {
    const copy = await ask<Copy>('/copy', { quiet: true });
    if (count || owner() !== copy.user.id) return;
    if (before !== changes) return soon();
    await use('readwrite', (kept) => {
      kept.put(copy, 'copy');
      kept.put(Date.now(), 'keptAt');
    });
    copied = true;
  } catch {
    // The old copy stays, and the next opening asks again.
  }
}
async function refreshOld() {
  if (!copied || Date.now() - ((await read<number>('keptAt').catch(() => 0)) ?? 0) > OLD) soon();
}

/* ---------- Sending ---------- */

let going: Promise<void> | null = null;
/** Asks whether the server answers again, sends what waits, in its order, and lets the pages load. */
export function reconnect(): Promise<void> {
  // Two windows must not send the same change at once.
  return (going ??= (navigator.locks ? navigator.locks.request('pulsora-send', send) as Promise<void> : send()).catch(() => {}).finally(() => { going = null; }));
}

async function send() {
  const { user } = await ask<{ user: User | null }>('/session', {}, PATIENCE);
  cut = false;
  const mine = user?.id === owner();
  onSession(user);
  if (!mine) return tell();
  for (let next = (await queued())[0]; next; next = (await queued())[0]) {
    const { key, ...change } = next;
    if (!(await deliver(change, key))) return tell();
    changes++;
    local = true;
    count = Math.max(0, count - 1);
    changed();
  }
  count = 0;
  tell();
  if (!local) return;
  local = false;
  returns.forEach((listener) => listener());
  void refreshOld();
}

/** Trouble that goes away by itself: the change waits longer. */
const passes = (error: unknown) => !(error instanceof ApiError) || error.status === 0 || error.status >= 500 || [401, 403, 429].includes(error.status);
const post = ({ path, method, body }: Change) => ask(path, { method, body }, PATIENCE);

/** It came the first time, only the answer was lost, and it was changed or deleted since then: nothing is left to do and nobody has to be told. */
const cameBefore = ({ method }: Change, error: unknown) => method === 'POST' && ['record_changed', 'not_found'].includes(errorCode(error));

/** True when the change has left the queue: accepted, or refused and put aside for the person to see. */
async function deliver(change: Change, key: number): Promise<boolean> {
  try {
    await post(change);
  } catch (error) {
    if (passes(error)) return false;
    // Already deleted, here or elsewhere
    if (change.method !== 'DELETE' || errorCode(error) !== 'not_found') {
      try {
        const copy = await ask<Copy>('/copy');
        await use('readwrite', (kept) => void kept.put(copy, 'copy'));
        // Changed on another device since: only its owner can say which of the two is right.
        if (errorCode(error) === 'record_changed' || cameBefore(change, error)) throw error;
        const better = mended(change, copy);
        if (!better) throw error;
        await post(better);
        change = better;
      } catch (again) {
        if (passes(again)) return false;
        // Only a deletion has no body: there is nothing to enter again.
        // Of several changes of one record only the last one matters.
        if (change.body && !cameBefore(change, again)) refused = [...refused.filter((one) => one.method === 'POST' || one.path !== change.path), change];
        await use('readwrite', (kept, queue) => {
          kept.put(refused, 'refused');
          queue.delete(key);
        });
        return true;
      }
    }
  }
  await accept(change, key);
  return true;
}

export function forgetRefused() {
  refused = [];
  use('readwrite', (kept) => void kept.delete('refused')).catch(() => {});
  changed();
}

/* ---------- Whose copy it is ---------- */

/** Takes everything off the device. */
export async function forget() {
  if (!owner()) return;
  try { localStorage.removeItem(MARK); } catch { /* It was not there either */ }
  clearTimeout(timer);
  changes++;
  [count, copied, refused, cut, local] = [0, false, [], false, false];
  await use('readwrite', (kept, queue) => { kept.clear(); queue.clear(); }).catch(() => {});
  changed();
}

/** The server has ended the session. What was not sent waits for the same person to sign in again. */
export async function signedOut() {
  await ready;
  if (!count) return forget();
  copied = false;
  await use('readwrite', (kept) => void kept.delete('copy')).catch(() => {});
}

/** Somebody is signed in: their copy begins, and that of another person goes. */
export async function claim(user: User) {
  await ready;
  if (!user.verified || user.locked) return forget();
  if (owner() !== user.id) {
    await forget();
    try { localStorage.setItem(MARK, user.id); } catch { return; }
  }
  // Keeps the files of the app, so that it opens at all (public/sw.js).
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (count) void reconnect();
  else void refreshOld();
}

/** Who was here the last time, when the server cannot be asked */
export async function keptUser(): Promise<User | null> {
  await ready;
  return copied ? (await read<Copy>('copy').catch(() => undefined))?.user ?? null : null;
}

const retry = () => {
  if (owner() && (cut || count) && navigator.onLine && document.visibilityState === 'visible') void reconnect();
};
/** Begins to notice when the internet goes and comes back, once for the whole app. */
export function watchDevice() {
  window.addEventListener('online', () => { tell(); retry(); });
  window.addEventListener('offline', tell);
  document.addEventListener('visibilitychange', retry);
  setInterval(retry, RETRY);
  if (!('BroadcastChannel' in window)) return;
  others = new BroadcastChannel('pulsora');
  others.addEventListener('message', async () => {
    const before = count;
    await look();
    if (before !== count) returns.forEach((listener) => listener());
  });
}
