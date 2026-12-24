import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ask, errorCode, setCurrencyHandler, setSignedOutHandler } from '../src/lib/request';

const answer = (status: number, body?: unknown, headers: Record<string, string> = {}) => new Response(body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
const fetching = vi.fn<typeof fetch>();
const codeOf = (promise: Promise<unknown>) => promise.then(() => 'no error', (error: ApiError) => [error.code, error.status, error.field]);

beforeEach(() => { vi.stubGlobal('fetch', fetching); });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  fetching.mockReset();
  setSignedOutHandler(() => {});
  setCurrencyHandler(() => {});
});

describe('a request', () => {
  it('sends JSON and reads the answer', async () => {
    fetching.mockResolvedValue(answer(201, { ok: 1 }));
    expect(await ask('/x', { method: 'POST', body: { a: 'ö' } })).toEqual({ ok: 1 });
    const [url, init] = fetching.mock.calls[0]!;
    expect([url, init!.method, init!.body, init!.credentials]).toEqual(['/api/x', 'POST', '{"a":"ö"}', 'same-origin']);
  });
  it('a GET has no body, and 204 has no answer', async () => {
    fetching.mockResolvedValue(answer(204));
    expect(await ask('/x')).toBeUndefined();
    expect(fetching.mock.calls[0]![1]).not.toHaveProperty('body');
  });
  it('passes on the code and the field of the server', async () => {
    fetching.mockResolvedValue(answer(422, { error: 'too_long', field: 'note' }));
    expect(await codeOf(ask('/x'))).toEqual(['too_long', 422, 'note']);
  });
  it('a page instead of an answer is an error of the server, also with status 200', async () => {
    for (const status of [200, 502]) {
      fetching.mockResolvedValue(answer(status, '<html>'));
      expect(await codeOf(ask('/x'))).toEqual(['server_error', status, undefined]);
    }
  });
  it('tells about an ended session, unless asked quietly', async () => {
    const out = vi.fn();
    setSignedOutHandler(out);
    fetching.mockImplementation(async () => answer(401, { error: 'signed_out' }));
    await codeOf(ask('/x', { quiet: true }));
    expect(out).not.toHaveBeenCalled();
    await codeOf(ask('/x'));
    expect(out).toHaveBeenCalledOnce();
    fetching.mockResolvedValue(answer(401, { error: 'wrong_login' }));
    await codeOf(ask('/x'));
    expect(out).toHaveBeenCalledOnce();
  });
  it('tells about the currency of the account', async () => {
    const seen = vi.fn();
    setCurrencyHandler(seen);
    fetching.mockResolvedValue(answer(200, {}, { 'x-currency': 'USD' }));
    await ask('/x');
    expect(seen).toHaveBeenCalledWith('USD');
  });
});

describe('without a connection', () => {
  const hang: typeof fetch = (_, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))));
  it('is a network error', async () => {
    fetching.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await codeOf(ask('/x'))).toEqual(['network', 0, undefined]);
  });
  it('gives up when patience ends', async () => {
    vi.useFakeTimers();
    fetching.mockImplementation(hang);
    const result = codeOf(ask('/x', {}, 8000));
    await vi.advanceTimersByTimeAsync(8000);
    expect(await result).toEqual(['network', 0, undefined]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('a request the app itself has cancelled is not a network error', async () => {
    fetching.mockImplementation(hang);
    const stop = new AbortController();
    const result = ask('/x', { signal: stop.signal }).catch((error: Error) => error.name);
    stop.abort();
    expect(await result).toBe('AbortError');
  });
});

it('anything unknown is an error of the server', () => {
  expect([errorCode(new ApiError('network', 0)), errorCode(new Error('x')), errorCode(undefined)]).toEqual(['network', 'server_error', 'server_error']);
});
