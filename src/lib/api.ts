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

export async function api<T = void>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal; quiet?: boolean } = {}): Promise<T> {
  // `quiet`: an ended session is not announced, because somebody else asks about it.
  const { method = 'GET', body, signal, quiet } = options;
  const init: RequestInit = { method, credentials: 'same-origin', signal };
  if (method !== 'GET') {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body ?? {});
  }
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('network', 0);
  }
  const currency = response.headers.get('x-currency');
  if (currency) onCurrency(currency);
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as { error?: string; field?: string } | null;
  if (!response.ok || !data) {
    if (!quiet && response.status === 401 && data?.error === 'signed_out') onSignedOut();
    throw new ApiError(data?.error ?? 'server_error', response.status, data?.field);
  }
  return data as T;
}

export const errorCode = (error: unknown) => (error instanceof ApiError ? error.code : 'server_error');
