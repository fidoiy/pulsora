import { expect, test } from '@playwright/test';
import { toDateString } from '../shared/dates';
import { client, freshEmail, key, ORIGIN } from './helpers';

const today = toDateString(new Date());
const record = (change: object = {}) => ({ type: 'expense', amount: 5000, categoryId: null, note: '', date: today, ...change });

test('account: register, duplicate, sign in, sign out', async ({ playwright }) => {
  const a = await client(playwright);
  const email = await a.register();
  expect((await a.call('GET', '/session')).body.user.email).toBe(email);

  const b = await client(playwright);
  expect(await b.call('POST', '/auth/register', { name: 'X', email: email.toUpperCase(), key: key() })).toMatchObject({ status: 409, body: { error: 'email_taken' } });
  const wrong = await b.call('POST', '/auth/login', { email, key: key('b') });
  const unknown = await b.call('POST', '/auth/login', { email: freshEmail(), key: key() });
  expect(wrong.status).toBe(401);
  expect(unknown.body).toEqual(wrong.body);

  const login = await b.call('POST', '/auth/login', { email, key: key() });
  expect(login.status).toBe(200);
  expect(JSON.stringify(login.body)).not.toMatch(/salt|hash/);
  expect(login.headers['set-cookie']).toMatch(/HttpOnly/);
  expect(login.headers['set-cookie']).toMatch(/SameSite=Lax/);
  expect(login.headers['cache-control']).toBe('no-store');

  // A copied cookie must stop working after sign-out.
  const cookie = login.headers['set-cookie']!.split(';')[0]!;
  await b.call('POST', '/auth/logout');
  const thief = await client(playwright);
  expect((await thief.call('GET', '/transactions', undefined, { Cookie: cookie })).status).toBe(401);
});

test('every private address refuses strangers', async ({ playwright }) => {
  const stranger = await client(playwright);
  for (const [method, path] of [
    ['GET', '/transactions'], ['POST', '/transactions'], ['PUT', '/transactions/x'], ['DELETE', '/transactions/x'],
    ['GET', '/categories'], ['POST', '/categories'], ['PUT', '/categories/x'], ['DELETE', '/categories/x'],
    ['GET', `/summary?view=month&period=2026-12&today=${today}`], ['PATCH', '/me'], ['DELETE', '/me'], ['POST', '/me/password'],
  ] as const) {
    expect((await stranger.call(method, path)).status, `${method} ${path}`).toBe(401);
  }
});

test('one person can never see or touch the data of another', async ({ playwright }) => {
  const [a, b] = await Promise.all([client(playwright), client(playwright)]);
  await Promise.all([a.register(), b.register()]);
  const food = await a.category('expense', 'food');
  const mine = (await a.call('POST', '/transactions', record({ categoryId: food.id, note: 'secret' }))).body.transaction;

  expect((await b.call('GET', '/transactions')).body.items).toEqual([]);
  expect((await b.call('GET', '/transactions?q=secret')).body.items).toEqual([]);
  expect((await b.call('GET', `/transactions?category=${food.id}`)).body.items).toEqual([]);
  expect((await b.call('PUT', `/transactions/${mine.id}`, record({ amount: 1 }))).status).toBe(404);
  expect((await b.call('DELETE', `/transactions/${mine.id}`)).status).toBe(404);
  expect((await b.call('PUT', `/categories/${food.id}`, { name: 'Hacked', icon: 'paw', color: 'teal' })).status).toBe(404);
  expect((await b.call('DELETE', `/categories/${food.id}`)).status).toBe(404);
  expect(await b.call('POST', '/transactions', record({ categoryId: food.id }))).toMatchObject({ status: 400, body: { error: 'invalid_category' } });
  const summary = (await b.call('GET', `/summary?view=year&period=${today.slice(0, 4)}&today=${today}`)).body;
  expect(summary.allTime).toEqual({ income: 0, expense: 0 });

  expect((await a.call('GET', '/transactions')).body.items).toMatchObject([{ id: mine.id, amount: 5000, note: 'secret', categoryId: food.id }]);
});

test('writes from other sites, broken input and injections are refused', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  expect((await a.call('POST', '/transactions', record(), { Origin: 'https://evil.example' })).status).toBe(403);
  expect((await a.call('POST', '/transactions', record(), { 'Content-Type': 'text/plain' })).status).toBe(415);
  for (const bad of [{ amount: -5 }, { amount: 1.5 }, { amount: '5000' }, { amount: 1e15 }, { date: '2026-02-30' }, { date: '2999-01-01' }, { type: 'x' }, { note: 'x'.repeat(201) }]) {
    expect((await a.call('POST', '/transactions', record(bad))).status, JSON.stringify(bad)).toBe(400);
  }
  const salary = await a.category('income', 'salary');
  expect((await a.call('POST', '/transactions', record({ categoryId: salary.id }))).body.error).toBe('invalid_category');

  const nasty = `'); DROP TABLE users; -- <img src=x onerror=alert(1)> 100%_`;
  await a.call('POST', '/transactions', record({ note: nasty }));
  expect((await a.call('GET', `/transactions?q=${encodeURIComponent("'); DROP")}`)).body.items[0].note).toBe(nasty);
  expect((await a.call('GET', '/transactions?q=%25zz')).body.items).toEqual([]);
  expect((await a.call('GET', '/transactions?cursor=broken')).status).toBe(400);
});

test('monthly and yearly sums are exact', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const [food, home, salary] = await Promise.all([a.category('expense', 'food'), a.category('expense', 'home'), a.category('income', 'salary')]);
  const add = (type: string, amount: number, date: string, categoryId: string | null) => a.call('POST', '/transactions', { type, amount, date, categoryId, note: '' });
  await Promise.all([
    add('income', 8_000_000, '2025-03-01', salary.id), add('income', 500_000, '2025-03-31', null),
    add('expense', 120_000, '2025-03-10', food.id), add('expense', 80_001, '2025-03-10', food.id), add('expense', 2_000_000, '2025-03-31', home.id),
    add('expense', 100_000, '2025-02-10', food.id), add('expense', 900_000, '2025-02-25', home.id), add('income', 7_000_000, '2025-02-28', salary.id),
    add('expense', 50_000, '2024-12-31', food.id), add('income', 1_000_000, '2024-03-05', salary.id),
  ]);

  const march = (await a.call('GET', `/summary?view=month&period=2025-03&today=${today}`)).body;
  expect(march.current).toEqual({ income: 8_500_000, expense: 2_200_001 });
  expect(march.previous).toEqual({ income: 7_000_000, expense: 1_000_000 });
  expect(march.previousIsPartial).toBe(false);
  expect(march.series).toEqual([{ slot: 1, income: 8_000_000, expense: 0 }, { slot: 10, income: 0, expense: 200_001 }, { slot: 31, income: 500_000, expense: 2_000_000 }]);
  expect(march.categories).toEqual(expect.arrayContaining([
    { categoryId: food.id, type: 'expense', amount: 200_001 }, { categoryId: home.id, type: 'expense', amount: 2_000_000 },
    { categoryId: salary.id, type: 'income', amount: 8_000_000 }, { categoryId: null, type: 'income', amount: 500_000 },
  ]));
  expect(march.allTime).toEqual({ income: 16_500_000, expense: 3_250_001 });

  // Seen from 12 March, February counts only up to the 12th.
  const running = (await a.call('GET', '/summary?view=month&period=2025-03&today=2025-03-12')).body;
  expect(running.previous).toEqual({ income: 0, expense: 100_000 });
  expect(running.previousIsPartial).toBe(true);

  const year = (await a.call('GET', `/summary?view=year&period=2025&today=${today}`)).body;
  expect(year.current).toEqual({ income: 15_500_000, expense: 3_200_001 });
  expect(year.previous).toEqual({ income: 1_000_000, expense: 50_000 });
  expect(year.series).toEqual([{ slot: 2, income: 7_000_000, expense: 1_000_000 }, { slot: 3, income: 8_500_000, expense: 2_200_001 }]);
});

test('history pages neither repeat nor lose records', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  for (let i = 0; i < 95; i += 19) {
    await Promise.all(Array.from({ length: 19 }, (_, n) => a.call('POST', '/transactions', record({ amount: i + n + 1, date: `2025-05-0${(n % 3) + 1}` }))));
  }
  const seen: { id: string; date: string; amount: number }[] = [];
  let cursor = '';
  do {
    const { body } = await a.call('GET', `/transactions?type=expense${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
    if (!cursor) expect(body.total).toEqual({ count: 95, amount: (95 * 96) / 2 });
    seen.push(...body.items);
    cursor = body.nextCursor ?? '';
  } while (cursor);
  expect(seen).toHaveLength(95);
  expect(new Set(seen.map((s) => s.id)).size).toBe(95);
  expect(seen.map((s) => s.date)).toEqual(seen.map((s) => s.date).sort().reverse());
});

test('categories: custom, renamed, duplicate, deleted', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const look = { icon: 'paw', color: 'teal' };
  const created = await a.call('POST', '/categories', { type: 'expense', name: 'Pets', ...look });
  expect(created.status).toBe(201);
  expect((await a.call('POST', '/categories', { type: 'expense', name: 'pets', ...look })).body.error).toBe('category_exists');
  expect((await a.call('POST', '/categories', { type: 'income', name: 'Pets', ...look })).status).toBe(201);
  const food = await a.category('expense', 'food');
  await a.call('PUT', `/categories/${food.id}`, { name: 'Groceries', keepName: true, ...look });
  expect(await a.category('expense', 'food')).toMatchObject({ name: '', icon: 'paw' });

  const id = created.body.category.id;
  await a.call('POST', '/transactions', record({ categoryId: id }));
  expect((await a.call('DELETE', `/categories/${id}`)).status).toBe(204);
  expect((await a.call('GET', '/transactions?category=none')).body.items).toMatchObject([{ amount: 5000, categoryId: null }]);
});

test('password change signs other devices out; deletion erases everything', async ({ playwright }) => {
  const [a, b] = await Promise.all([client(playwright), client(playwright)]);
  const email = await a.register();
  await b.call('POST', '/auth/login', { email, key: key() });
  expect((await a.call('POST', '/me/password', { key: key('b'), newKey: key('c') })).body.error).toBe('wrong_password');
  expect((await a.call('POST', '/me/password', { key: key(), newKey: key('c') })).status).toBe(204);
  expect((await b.call('GET', '/transactions')).status).toBe(401);
  expect((await a.call('GET', '/transactions')).status).toBe(200);
  expect((await b.call('POST', '/auth/login', { email, key: key() })).status).toBe(401);

  await a.call('POST', '/transactions', record());
  expect((await a.call('DELETE', '/me', { key: key() })).status).toBe(400);
  expect((await a.call('DELETE', '/me', { key: key('c') })).status).toBe(204);
  expect((await a.call('GET', '/session')).body.user).toBeNull();
  const again = await client(playwright);
  await again.register(email);
  expect((await again.call('GET', '/transactions')).body.total).toEqual({ count: 0, amount: 0 });
});

test('guessing a password is cut off after ten tries', async ({ playwright }) => {
  const a = await client(playwright);
  const email = await a.register();
  const b = await client(playwright);
  for (let i = 0; i < 10; i++) expect((await b.call('POST', '/auth/login', { email, key: key('b') })).status).toBe(401);
  expect((await b.call('POST', '/auth/login', { email, key: key() })).status).toBe(429);
});

test('pages are served with protective headers', async ({ request }) => {
  const headers = (await request.get(`${ORIGIN}/`)).headers();
  expect(headers['content-security-policy']).toContain("script-src 'self'");
  expect(headers['x-frame-options']).toBe('DENY');
});
