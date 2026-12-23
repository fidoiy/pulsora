import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Category } from '../../shared/types';
import { api, errorCode } from './api';

interface Resource<T> {
  data: T | undefined;
  error: string | null;
  /** True while newer data is on its way; the previous data stays visible meanwhile */
  loading: boolean;
  reload: () => void;
}

/** Loads a path and reloads it whenever anything was changed. Pass null to wait. */
export function useResource<T>(path: string | null, version: number): Resource<T> {
  const [state, setState] = useState<{ data: T | undefined; error: string | null; loading: boolean }>({
    data: undefined, error: null, loading: true,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: null }));
    api<T>(path, { signal: controller.signal }).then(
      (data) => !controller.signal.aborted && setState({ data, error: null, loading: false }),
      (error) => !controller.signal.aborted && setState((previous) => ({ ...previous, error: errorCode(error), loading: false })),
    );
    return () => controller.abort();
  }, [path, version, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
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
  /** Says what happened; with an id, the record it happened to lights up in the lists for a moment */
  notify: (message: string, recordId?: string) => void;
  freshId: string | null;
}

const DataContext = createContext<Data | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState<{ id: number; message: string; recordId: string | null; leaving?: boolean } | null>(null);
  const timer = useRef<number>(undefined);
  const categories = useResource<{ categories: Category[] }>('/categories', version);
  const list = categories.data?.categories;

  const changed = useCallback(() => setVersion((n) => n + 1), []);
  const notify = useCallback((message: string, recordId?: string) => {
    window.clearTimeout(timer.current);
    setToast({ id: Date.now(), message, recordId: recordId ?? null });
    timer.current = window.setTimeout(() => {
      setToast((shown) => shown && { ...shown, leaving: true });
      timer.current = window.setTimeout(() => setToast(null), 200);
    }, 3000);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const categoryById = useMemo(() => new Map((list ?? []).map((category) => [category.id, category])), [list]);
  const [counted] = useState(() => new Map<string, string>());
  const value = { counted, version, changed, categories, categoryById, notify, freshId: toast?.recordId ?? null };
  return (
    <DataContext value={value}>
      {children}
      <div className="toast-area" role="status">
        {toast && <div className="toast" data-leaving={toast.leaving}>
          <svg key={toast.id} viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" pathLength="1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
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
