import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); });

/** The app as a browser starts it, with a session that is not answered yet */
async function opened(path: string, signedIn: boolean) {
  const asked: string[] = [];
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: (name: string) => (name === 'signed-in' && signedIn ? '1' : null), setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal('window', { location: { pathname: path }, setTimeout, clearTimeout, addEventListener: () => {} });
  vi.stubGlobal('fetch', (url: string) => { asked.push(url.split('?')[0]!); return new Promise(() => {}); });
  // In this order the app loads them. The data once waited for the session: the two files needed each other, and the first request left before its file was ready.
  await import('../src/lib/early');
  await import('../src/lib/session');
  await new Promise((done) => setTimeout(done, 20));
  return asked.sort();
}

it('the data of the opened page is asked for together with the session, not after it', async () => {
  expect(await opened('/stats', true)).toEqual(['/api/categories', '/api/session', '/api/summary', '/api/wallets']);
  expect(await opened('/', true)).toContain('/api/transactions');
});

it('without a session, or on a page of its own, only the session is asked for', async () => {
  expect(await opened('/stats', false)).toEqual(['/api/session']);
  expect(await opened('/settings', true)).toEqual(['/api/session']);
});
