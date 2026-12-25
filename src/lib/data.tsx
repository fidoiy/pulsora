import { Check } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Category, Wallet } from '../../shared/types';
import { api, errorCode } from './api';
import { onReturn } from './device';
import { takeEarly } from './early';
import { today } from './format';
import { T_LEAVE } from './motion';

interface Resource<T> {
  data: T | undefined;
  error: string | null;
  /** True while newer data is on its way; the previous data stays visible meanwhile */
  loading: boolean;
  reload: () => void;
}

/** Answers of this visit, only in memory, so a page seen before opens at once. A change makes all of them old. */
let seen = new Map<string, { version: number; at: number; data: unknown }>();
const FRESH = 10_000;

function keep(path: string, version: number, data: unknown) {
  seen.delete(path);
  seen.set(path, { version, at: Date.now(), data });
  if (seen.size > 40) seen.delete(seen.keys().next().value!);
}

/** Loads what a page will need, before it is opened. */
export function preload(paths: string[], version: number) {
  const mine = seen;
  for (const path of paths) {
    // An answer that comes after its person has signed out is dropped.
    if (seen.get(path)?.version !== version) api(path).then((data) => { if (mine === seen) keep(path, version, data); }, () => {});
  }
}

/** Out of sight for so long, the page may be old: another device has added something. Less, and a long list opened by hand would close for nothing. */
const AWAY = 5 * 60_000;

/** What could not be loaded: when the network is back all of it is asked for, not only what showed the message. */
const failed = new Set<() => void>();
/** How long after a failure it is asked for again; twice as long each time, so a server in trouble is not pressed. */
const PATIENCE = 5_000, LONGEST = 60_000;

/** Loads a path and reloads it whenever anything was changed. Pass null to wait. A failed one is asked for again by itself. */
export function useResource<T>(path: string | null, version: number): Resource<T> {
  const [state, setState] = useState<{ data: T | undefined; error: string | null; loading: boolean }>(() => {
    const known = path === null ? undefined : seen.get(path);
    return { data: known?.version === version ? known.data as T : undefined, error: null, loading: true };
  });
  const [attempt, setAttempt] = useState(0);
  /** Asked again without a press: the message stays until there is an answer */
  const quiet = useRef(false);
  const tries = useRef(0);

  useEffect(() => {
    if (path === null) return;
    const silent = quiet.current;
    quiet.current = false;
    const known = seen.get(path);
    if (known?.version === version && !attempt) {
      const fresh = Date.now() - known.at < FRESH;
      setState({ data: known.data as T, error: null, loading: !fresh });
      if (fresh) return;
    }
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: silent ? previous.error : null }));
    const load = () => api<T>(path, { signal: controller.signal });
    // When the app opens, its first answers are already on their way.
    const early = version === 0 && !attempt ? takeEarly(path) as Promise<T | undefined> | undefined : undefined;
    (early ? early.then((data) => data ?? load()) : load()).then(
      (data) => {
        if (controller.signal.aborted) return;
        keep(path, version, data);
        tries.current = 0;
        setState({ data, error: null, loading: false });
      },
      (error) => !controller.signal.aborted && setState((previous) => ({ ...previous, error: errorCode(error), loading: false })),
    );
    return () => controller.abort();
  }, [path, version, attempt]);

  const again = useCallback(() => { quiet.current = true; setAttempt((n) => n + 1); }, []);
  const { error, loading } = state;
  useEffect(() => {
    if (!error) return;
    failed.add(again);
    return () => void failed.delete(again);
  }, [error, again]);
  useEffect(() => {
    if (!error || loading) return;
    const timer = window.setTimeout(again, Math.min(PATIENCE * 2 ** tries.current++, LONGEST));
    return () => window.clearTimeout(timer);
  }, [error, loading, again]);
  const reload = useCallback(() => { for (const ask of new Set([again, ...failed])) ask(); }, [again]);
  return { ...state, reload };
}

interface Data {
  /** Numbers already shown to this person: one counts only when it is new or has changed */
  counted: Map<string, string>;
  /** Grows after every change, so open screens reload themselves */
  version: number;
  changed: () => void;
  categories: Resource<{ categories: Category[] }>;
  categoryById: Map<string, Category>;
  /** `transfers`: whether there are any */
  wallets: Resource<{ wallets: Wallet[]; transfers: boolean }>;
  /** Says what happened; with an id, the record it happened to lights up in the lists for a moment */
  notify: (message: string, recordId?: string) => void;
  freshId: string | null;
}

const DataContext = createContext<Data | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  // Nothing of one person stays for the next one.
  useState(() => { seen = new Map(); });
  useEffect(() => () => { seen = new Map(); }, []);
  const [toast, setToast] = useState<{ id: number; message: string; recordId: string | null; leaving?: boolean } | null>(null);
  const timer = useRef<number>(undefined);
  const categories = useResource<{ categories: Category[] }>('/categories', version);
  const wallets = useResource<{ wallets: Wallet[]; transfers: boolean }>('/wallets', version);
  const list = categories.data?.categories;

  const refresh = useCallback(() => setVersion((n) => n + 1), []);
  /** The same app in the other tabs and windows of this browser */
  const tabs = useRef<BroadcastChannel>(undefined);
  const changed = useCallback(() => {
    refresh();
    tabs.current?.postMessage('');
  }, [refresh]);
  // What the device answered itself is asked for again when the internet is back.
  useEffect(() => onReturn(refresh), [refresh]);
  // An app left open overnight must not call yesterday "today".
  useEffect(() => {
    let left = { at: Date.now(), day: today() };
    // Changed in another tab: seen at once when both are in sight, else when the person comes back to this one.
    let old = false;
    const seenAgain = () => {
      if (document.visibilityState === 'hidden') left = { at: Date.now(), day: today() };
      else if (old || Date.now() - left.at > AWAY || left.day !== today()) { old = false; refresh(); }
    };
    document.addEventListener('visibilitychange', seenAgain);
    if ('BroadcastChannel' in window) {
      tabs.current = new BroadcastChannel('pulsora-changed');
      tabs.current.onmessage = () => { if (document.visibilityState === 'hidden') old = true; else refresh(); };
    }
    return () => {
      document.removeEventListener('visibilitychange', seenAgain);
      tabs.current?.close();
    };
  }, [refresh]);
  const notify = useCallback((message: string, recordId?: string) => {
    window.clearTimeout(timer.current);
    setToast({ id: Date.now(), message, recordId: recordId ?? null });
    timer.current = window.setTimeout(() => {
      setToast((shown) => shown && { ...shown, leaving: true });
      timer.current = window.setTimeout(() => setToast(null), T_LEAVE);
    }, 3000);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const categoryById = useMemo(() => new Map((list ?? []).map((category) => [category.id, category])), [list]);
  const [counted] = useState(() => new Map<string, string>());
  const value = { counted, version, changed, categories, categoryById, wallets, notify, freshId: toast?.recordId ?? null };
  return (
    <DataContext value={value}>
      {children}
      <div className="toast-area" role="status">
        {toast && <div className="toast" data-leaving={toast.leaving}>
          <Check key={toast.id} size={16} aria-hidden="true" />
          <span key={`text-${toast.id}`}>{toast.message}</span>
        </div>}
      </div>
    </DataContext>
  );
}

export function useData() {
  const value = useContext(DataContext);
  if (!value) throw new Error('useData needs DataProvider');
  return value;
}
