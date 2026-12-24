export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    public field?: string,
  ) {
    super(code);
  }
}

let onSignedOut = () => {};
export const setSignedOutHandler = (handler: () => void) => {
  onSignedOut = handler;
};

let onCurrency = (_currency: string) => {};
export const setCurrencyHandler = (handler: (currency: string) => void) => {
  onCurrency = handler;
};

export interface Options { method?: string; body?: unknown; signal?: AbortSignal; quiet?: boolean }

/** Asks the server. `patience`: how long to wait before it counts as no connection; without it, as long as the browser does. */
export async function ask<T = void>(path: string, options: Options = {}, patience = 0): Promise<T> {
  // `quiet`: an ended session is not announced, because somebody else asks about it.
  const { method = 'GET', body, signal, quiet } = options;
  const waiting = new AbortController();
  const stop = () => waiting.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop);
  const timer = patience ? setTimeout(stop, patience) : undefined;
  const init: RequestInit = { method, credentials: 'same-origin', signal: waiting.signal };
  if (method !== 'GET') {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body ?? {});
  }
  let response: Response;
  let text: string;
  try {
    response = await fetch(`/api${path}`, init);
    text = await response.text();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('network', 0);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
  const currency = response.headers.get('x-currency');
  if (currency) onCurrency(currency);
  if (response.status === 204) return undefined as T;
  let data: { error?: string; field?: string } | null = null;
  try { data = JSON.parse(text); } catch { /* Not an answer of the app */ }
  if (!response.ok || !data) {
    if (!quiet && response.status === 401 && data?.error === 'signed_out') onSignedOut();
    throw new ApiError(data?.error ?? 'server_error', response.status, data?.field);
  }
  return data as T;
}

export const errorCode = (error: unknown) => (error instanceof ApiError ? error.code : 'server_error');
