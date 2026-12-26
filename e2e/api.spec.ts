import { expect, test } from '@playwright/test';
import { toDateString } from '../shared/dates';
import type { Copy } from '../shared/types';
import { answerFrom, withChanges, type Change } from '../src/lib/copy';
import { client, codeOf, freshEmail, key, letter, ORIGIN, recoveryCodeOf } from './helpers';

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
    ['GET', `/summary?view=month&period=2026-12&today=${today}`], ['PATCH', '/me'], ['DELETE', '/me'], ['DELETE', '/me/data'], ['POST', '/me/password'], ['PUT', '/me/photo'], ['DELETE', '/me/photo'], ['GET', '/photos/x'], ['GET', '/me/rates'], ['GET', '/wallets'], ['GET', '/copy'], ['GET', '/debts'], ['GET', '/repeats'], ['PUT', '/repeats/x'], ['POST', '/repeats/x/next'], ['DELETE', '/repeats/x'], ['GET', '/goals'], ['PUT', '/goals/x'], ['DELETE', '/goals/x'], ['GET', '/push/key'], ['PUT', '/push'], ['DELETE', '/push'], ['GET', `/frequent?today=${today}`], ['PUT', '/wallets/humo'], ['DELETE', '/wallets/humo'], ['POST', '/transfers'], ['PUT', '/transfers/x'], ['DELETE', '/transfers/x'], ['GET', '/admin'], ['DELETE', '/admin/people/x'],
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
  expect(summary.since).toBeNull();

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

  const range = (await a.call('GET', `/summary?view=range&period=2025-02-25_2025-03-10&today=${today}`)).body;
  expect(range.current).toEqual({ income: 15_000_000, expense: 1_100_001 });
  expect(range.previous).toEqual({ income: 0, expense: 0 });
  expect(range.series).toEqual([
    { slot: 1, income: 0, expense: 900_000 }, { slot: 4, income: 7_000_000, expense: 0 },
    { slot: 5, income: 8_000_000, expense: 0 }, { slot: 14, income: 0, expense: 200_001 },
  ]);
  expect((await a.call('GET', `/summary?view=range&period=2025-03-10_2025-02-25&today=${today}`)).status).toBe(400);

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
  // The database knows capitals only of Latin letters, the server of all
  const own = await a.call('POST', '/categories', { type: 'expense', name: 'Еда', ...look });
  expect((await a.call('POST', '/categories', { type: 'expense', name: 'еда', ...look })).body).toEqual({ error: 'category_exists', field: 'name' });
  expect((await a.call('PUT', `/categories/${created.body.category.id}`, { name: 'ЕДА', ...look })).status).toBe(409);
  expect((await a.call('PUT', `/categories/${own.body.category.id}`, { name: 'ЕДА', ...look })).status).toBe(204);
  expect((await a.call('POST', '/categories', { type: 'income', name: 'Pets', ...look })).status).toBe(201);
  const food = await a.category('expense', 'food');
  await a.call('PUT', `/categories/${food.id}`, { name: 'Groceries', keepName: true, ...look });
  expect(await a.category('expense', 'food')).toMatchObject({ name: '', icon: 'paw' });

  const id = created.body.category.id;
  await a.call('POST', '/transactions', record({ categoryId: id }));
  const used = (await a.call('GET', '/categories')).body.categories.filter(({ count }: { count: number }) => count > 0);
  expect(used).toMatchObject([{ id, count: 1 }]);
  expect((await a.call('DELETE', `/categories/${id}`)).status).toBe(204);
  expect((await a.call('GET', '/transactions?category=none')).body.items).toMatchObject([{ amount: 5000, categoryId: null }]);
});

test('a category made for a limit is a category like any other once it is made again', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const taxi = { type: 'expense', name: 'Такси', icon: 'car', color: 'blue', need: 'want' };
  const made = await a.call('POST', '/categories', { ...taxi, limit: 500, forLimit: true });
  expect(made).toMatchObject({ status: 201, body: { category: { leftOver: false, limit: 500 } } });
  const { id } = made.body.category;
  // While it has its limit it is offered, so its name is taken
  expect((await a.call('POST', '/categories', { ...taxi, name: 'такси' })).body.error).toBe('category_exists');
  await a.call('POST', '/transactions', record({ categoryId: id }));
  await a.call('PUT', `/categories/${id}`, { ...taxi, limit: null });
  const left = (await a.call('GET', '/categories')).body.categories.find((one: { id: string }) => one.id === id);
  expect(left).toMatchObject({ leftOver: true, limit: null });
  const again = await a.call('POST', '/categories', { ...taxi, name: 'такси', color: 'teal', limit: 700 });
  expect(again).toMatchObject({ status: 201, body: { category: { id, name: 'такси', color: 'teal', count: 1, limit: 700, leftOver: false } } });
  const list = (await a.call('GET', '/categories')).body.categories.filter((one: { id: string }) => one.id === id);
  expect(list).toMatchObject([{ leftOver: false, count: 1, limit: 700 }]);
});

test('a person sees their own devices and signs one of them out', async ({ playwright }) => {
  const [a, second, other] = await Promise.all([client(playwright), client(playwright), client(playwright)]);
  const email = freshEmail();
  await a.register(email);
  await other.register();
  expect((await second.call('POST', '/auth/login', { email, key: key() })).status).toBe(200);
  const list = async (who: typeof a) => (await who.call('GET', '/me/devices')).body.devices as { id: string; here: boolean }[];
  const devices = await list(a);
  expect(devices.map(({ here }) => here)).toEqual([true, false]);
  expect(Object.keys(devices[0]!).sort()).toEqual(['here', 'id', 'name', 'seenAt']);
  expect(await list(other)).toHaveLength(1);
  // Neither somebody else nor the device itself ends a session here
  await other.call('DELETE', `/me/devices/${devices[1]!.id}`);
  await a.call('DELETE', `/me/devices/${devices[0]!.id}`);
  expect(await list(a)).toHaveLength(2);
  expect((await a.call('DELETE', `/me/devices/${devices[1]!.id}`)).status).toBe(204);
  expect((await second.call('GET', '/me/devices')).status).toBe(401);
  expect(await list(a)).toHaveLength(1);
});

test('a sixth device signs out the one not used for the longest time', async ({ playwright }) => {
  const all = await Promise.all(Array.from({ length: 7 }, () => client(playwright)));
  const email = freshEmail();
  await all[0]!.register(email);
  for (const one of all.slice(1, 6)) expect((await one.call('POST', '/auth/login', { email, key: key() })).status).toBe(200);
  const open = () => Promise.all(all.map(async (one) => (await one.call('GET', '/me/devices')).status));
  expect(await open()).toEqual([401, 200, 200, 200, 200, 200, 401]);
  expect((await all[6]!.call('POST', '/auth/login', { email, key: key() })).status).toBe(200);
  expect(await open()).toEqual([401, 401, 200, 200, 200, 200, 200]);
  expect((await all[6]!.call('GET', '/me/devices')).body.devices).toHaveLength(5);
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

test('a session ends by itself, and nobody is let in with it', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register(`late-${freshEmail()}`); // see `e2e/setup.sql`
  expect((await a.call('GET', '/transactions')).status).toBe(401);
  expect((await a.call('GET', '/session')).body.user).toBeNull();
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
  // Cloudflare may not add its visitor counter to a page, and files with a hash in the name stay in the browser.
  expect(headers['cache-control']).toContain('no-transform');
  const script = /src="(\/assets\/[^"]+)"/.exec(await (await request.get('/')).text())![1]!;
  expect((await request.get(script)).headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  // A file that is not there must never be a page that the browser keeps in its place.
  const missing = await request.get('/assets/index-missing.css');
  expect(missing.status()).toBe(404);
  expect(missing.headers()['cache-control']).toBe('no-store');
  // Pages of the app open at any address, with the same protection.
  const page = await request.get('/expenses');
  expect(page.status()).toBe(200);
  expect(await page.text()).toContain('id="root"');
  expect(page.headers()['content-security-policy']).toBe(headers['content-security-policy']);
});

test('an address that does not exist is answered with 404, and every page with its own title', async ({ request }) => {
  for (const [path, title] of [['/', 'Free personal'], ['/login', 'Free personal'], ['/register', 'Create account'], ['/privacy', 'Privacy Policy'], ['/recover', ''], ['/stats', ''], ['/account', ''], ['/admin', '']] as const) {
    const page = await request.get(path);
    expect(page.status(), path).toBe(200);
    expect(await page.text()).toContain(`<title>${title}`);
  }
  for (const path of ['/nonsense', '/stats/x', '/.env', '/wp-login.php']) {
    const page = await request.get(path);
    expect(page.status(), path).toBe(404);
    expect(await page.text()).toContain('id="root"');
    expect(page.headers()['x-frame-options']).toBe('DENY');
  }
  // A browser that has seen the page asks only whether it changed: the answer must still have the page in it.
  const { etag = '' } = (await request.get('/')).headers();
  expect(etag).toBeTruthy();
  expect((await request.get('/stats', { headers: { 'If-None-Match': etag } })).status()).toBe(304);
  const again = await request.get('/nonsense', { headers: { 'If-None-Match': etag } });
  expect(again.status()).toBe(404);
  expect(await again.text()).toContain('id="root"');
  for (const path of ['/sitemap.xml', '/robots.txt', '/manifest.webmanifest']) expect((await request.get(path)).status(), path).toBe(200);
});

test('a new currency converts every record, and the way back is exact', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const amounts = async () => Object.fromEntries((await a.call('GET', '/transactions')).body.items.map((t: { note: string; amount: number; currency: string }) => [t.note, `${t.amount} ${t.currency}`]));
  const all = async () => (await a.call('GET', `/summary?view=month&period=${today.slice(0, 7)}&today=${today}`)).body.allTime;
  await a.call('POST', '/transactions', record({ type: 'income', amount: 1_200_000_000, note: 'salary' }));
  await a.call('POST', '/transactions', record({ amount: 5_000_033, note: 'rent' }));
  await a.call('POST', '/transactions', record({ amount: 1, note: 'tiny' }));

  expect(await a.call('PATCH', '/me', { currency: 'USD' })).toMatchObject({ status: 200, body: { user: { currency: 'USD' } } });
  // 12,000,000.00 / 12,000; 50,000.33 / 12,000 = 4.1667; nothing ever becomes zero
  expect(await amounts()).toEqual({ salary: '100000 USD', rent: '417 USD', tiny: '1 USD' });
  expect(await all()).toEqual({ income: 100_000, expense: 418 });

  await a.call('POST', '/transactions', record({ amount: 2500, note: 'book', currency: 'USD' }));
  const rent = (await a.call('GET', '/transactions?q=rent')).body.items[0];
  await a.call('PUT', `/transactions/${rent.id}`, { ...rent, note: 'rent, December' });
  const tiny = (await a.call('GET', '/transactions?q=tiny')).body.items[0];
  await a.call('PUT', `/transactions/${tiny.id}`, { ...tiny, amount: 300 });

  // Through other currencies and back: rounding does not add up, a new amount counts from the currency it was typed in
  for (const currency of ['EUR', 'KZT', 'RUB', 'UZS']) expect((await a.call('PATCH', '/me', { currency })).status).toBe(200);
  expect(await amounts()).toEqual({ salary: '1200000000 UZS', 'rent, December': '5000033 UZS', tiny: '3600000 UZS', book: '30000000 UZS' });
  expect(await all()).toEqual({ income: 1_200_000_000, expense: 38_600_033 });
});

test('a currency is refused when it is unknown or the sums would not fit', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  for (const currency of ['XXX', '', 5, null, 'toString', '__proto__']) expect((await a.call('PATCH', '/me', { currency })).status, String(currency)).toBe(400);
  await a.call('PATCH', '/me', { currency: 'USD' });
  await a.call('POST', '/transactions', record({ amount: 100_000_000_000_000 }));
  expect(await a.call('PATCH', '/me', { currency: 'UZS' })).toMatchObject({ status: 400, body: { error: 'conversion_too_big' } });
  expect((await a.call('GET', '/session')).body.user.currency).toBe('USD');
  expect((await a.call('GET', '/transactions')).body.items).toMatchObject([{ amount: 100_000_000_000_000, currency: 'USD' }]);
});

test('an amount typed in the old currency is never saved in the new one', async ({ playwright }) => {
  const [phone, laptop] = await Promise.all([client(playwright), client(playwright)]);
  const email = await phone.register();
  await laptop.call('POST', '/auth/login', { email, key: key() });
  const old = (await phone.call('POST', '/transactions', record({ amount: 6_000_000, currency: 'UZS' }))).body.transaction;
  await laptop.call('PATCH', '/me', { currency: 'USD' });
  expect(await phone.call('POST', '/transactions', record({ currency: 'UZS' }))).toMatchObject({ status: 409, body: { error: 'currency_changed' } });
  expect(await phone.call('PUT', `/transactions/${old.id}`, old)).toMatchObject({ status: 409, body: { error: 'currency_changed' } });
  const list = await phone.call('GET', '/transactions');
  expect(list.body.items).toMatchObject([{ amount: 500, currency: 'USD' }]);
  // How a page that is still open learns about the change
  expect(list.headers['x-currency']).toBe('USD');
});

test('changes made at the same moment on two devices do not hide or lose records', async ({ playwright }) => {
  const [phone, laptop] = await Promise.all([client(playwright), client(playwright)]);
  const email = await phone.register();
  await laptop.call('POST', '/auth/login', { email, key: key() });
  let count = 0;
  for (let i = 0; i < 12; i++) {
    const currency = i % 2 ? 'UZS' : 'USD';
    const [, , ...added] = await Promise.all([
      laptop.call('PATCH', '/me', { currency }),
      phone.call('PATCH', '/me', { name: `Name ${i}` }),
      ...Array.from({ length: 10 }, () => phone.call('POST', '/transactions', record({ amount: 1_200 }))),
    ]);
    count += added.filter(({ status }) => status === 201).length;
    const { user } = (await phone.call('GET', '/session')).body;
    expect(user).toMatchObject({ currency, name: `Name ${i}` });
    expect((await phone.call('GET', '/transactions')).body.total.count).toBe(count);
  }
});

test('the search does not care about capitals, in any alphabet', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const first = (await a.call('POST', '/transactions', record({ note: 'Базар Чорсу' }))).body.transaction;
  await a.call('POST', '/transactions', record({ note: 'OʻZBEKISTON Taxi' }));
  const found = async (q: string) => (await a.call('GET', `/transactions?q=${encodeURIComponent(q)}`)).body.items.length;
  for (const q of ['базар', 'БАЗАР', 'чорсу', 'taxi', 'TAXI', 'oʻzbek']) expect(await found(q), q).toBe(1);
  await a.call('PUT', `/transactions/${first.id}`, { ...first, note: 'ЁЛКА' });
  expect(await found('базар')).toBe(0);
  expect(await found('ёлка')).toBe(1);
});

test('a body that is too large is refused, also without a stated length', async () => {
  const body = () => new ReadableStream({
    start(controller) {
      for (let i = 0; i < 40; i++) controller.enqueue(new TextEncoder().encode(' '.repeat(1000)));
      controller.enqueue(new TextEncoder().encode('{}'));
      controller.close();
    },
  });
  const send = (init: object) => fetch(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, ...init });
  expect((await send({ body: 'x'.repeat(40_000) })).status).toBe(413);
  expect((await send({ body: body(), duplex: 'half' })).status).toBe(413);
});

test('strange requests get an answer, never a crash', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  for (const path of [
    '/summary', '/summary?view=month&period=2026-13&today=2026-12-23', '/summary?view=week&period=2026&today=2026-12-23', '/summary?view=year&period=2026&today=x',
    "/summary?view=range&period=2026-01-01'_2026-01-02&today=2026-12-23", '/transactions?type=x', '/transactions?from=2026-02-30',
    '/transactions?cursor=2026-01-01|x|y',
  ]) expect((await a.call('GET', path)).status, path).toBe(400);
  for (const path of [
    '/summary?view=range&period=1970-01-01_9999-12-31&today=2026-12-23', '/summary?view=year&period=9999&today=9999-12-31', '/summary?view=month&period=1970-01&today=1970-01-01',
    '/transactions?limit=-5', '/transactions?limit=abc', '/transactions?limit=1e9', '/transactions?from=2026-12-02&to=2026-12-01', '/transactions?category=nobody',
  ]) expect((await a.call('GET', path)).status, path).toBe(200);
  expect((await a.call('GET', '/nothing')).status).toBe(404);
  for (const body of [null, [], 'text', { name: '' }, { name: 5 }, { name: 'x'.repeat(61) }, { locale: 'english' }]) {
    const { status } = await a.call('PATCH', '/me', body);
    expect([200, 400], JSON.stringify(body)).toContain(status);
  }
  expect((await a.call('GET', '/session')).body.user).toMatchObject({ name: 'Test', locale: 'en', currency: 'UZS' });
});

test('a leap day, the edges of a month and the last cent are counted right', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  for (const [date, amount] of [['2024-01-31', 1], ['2024-02-01', 10], ['2024-02-29', 101], ['2024-03-01', 1000]] as const) await a.call('POST', '/transactions', record({ date, amount }));
  const month = async (period: string) => (await a.call('GET', `/summary?view=month&period=${period}&today=${today}`)).body.current.expense;
  expect([await month('2024-01'), await month('2024-02'), await month('2024-03')]).toEqual([1, 111, 1000]);
  expect((await a.call('GET', '/transactions?from=2024-02-01&to=2024-02-29')).body.total).toEqual({ count: 2, amount: 111 });
  // Sums stay whole numbers: 0.1 + 0.2 is exactly 0.3
  for (const amount of [10, 20]) await a.call('POST', '/transactions', record({ date: '2025-05-05', amount }));
  expect((await a.call('GET', `/summary?view=month&period=2025-05&today=${today}`)).body.current.expense).toBe(30);
});

test('a photo is seen only by its owner, and only a small JPEG is taken', async ({ playwright }) => {
  const [a, b] = await Promise.all([client(playwright), client(playwright)]);
  await Promise.all([a.register(), b.register()]);
  const jpeg = (bytes: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(bytes - 4, 7)]).toString('base64');
  const put = (photo: unknown) => a.call('PUT', '/me/photo', { photo });
  expect((await a.call('GET', '/session')).body.user.photo).toBe('');
  for (const bad of ['', 'not base64!', Buffer.from('<svg onload="alert(1)">').toString('base64'), jpeg(90_001), 5, null, ['x']]) {
    expect(await put(bad), String(bad).slice(0, 30)).toMatchObject({ status: 400, body: { error: 'photo_unreadable' } });
  }
  expect((await put(jpeg(200_000))).status).toBe(413);

  const first = (await put(jpeg(90_000))).body.user.photo;
  expect(first).toMatch(/^[0-9a-f]{32}$/);
  expect((await a.call('PATCH', '/me', { name: 'Other' })).body.user.photo).toBe(first);
  const { photo } = (await put(jpeg(500))).body.user;
  expect(photo).not.toBe(first);
  expect((await a.call('GET', '/session')).body.user.photo).toBe(photo);
  const seen = await a.photo(photo);
  expect(seen.headers).toMatchObject({ 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': expect.stringContaining('private') });
  expect(seen.data).toBe(jpeg(500));
  expect((await a.photo(first)).status).toBe(404);
  expect((await b.photo(photo)).status).toBe(404);

  expect((await b.call('DELETE', '/me/photo')).status).toBe(200);
  expect((await a.photo(photo)).status).toBe(200);
  expect((await a.call('DELETE', '/me/photo')).body.user.photo).toBe('');
  expect((await a.photo(photo)).status).toBe(404);
});

test('guessing a one-time code is cut off after ten tries', async ({ playwright }) => {
  const a = await client(playwright);
  const email = await a.register();
  const b = await client(playwright);
  const guess = () => b.call('POST', '/auth/recover', { email, code: 'AAAA-AAAA', newKey: key('b') });
  for (let i = 0; i < 10; i++) expect((await guess()).status).toBe(400);
  expect((await guess()).status).toBe(429);
});

test('a code from a letter sets a new password once and signs everyone else out', async ({ playwright }) => {
  const [owner, thief, other] = await Promise.all([client(playwright), client(playwright), client(playwright)]);
  const email = await owner.register(`old-${freshEmail()}`);
  await owner.call('POST', '/transactions', { type: 'expense', amount: 500, categoryId: null, note: '', date: today, currency: 'UZS' });
  await thief.call('POST', '/auth/login', { email, key: key() });
  const send = (to: string) => other.call('POST', '/auth/recover/send', { email: to });

  // The same answer with an account and without one, and never the code itself
  const nobody = freshEmail();
  for (const to of [nobody, email]) expect(await send(to)).toMatchObject({ status: 204, body: null });
  expect(await send('abc')).toMatchObject({ status: 400, body: { field: 'email' } });
  const first = await recoveryCodeOf(email);
  expect(await letter(nobody)).toBeNull();
  await send(email.toUpperCase());
  const code = await recoveryCodeOf(email, first);

  const recover = (change: object = {}) => other.call('POST', '/auth/recover', { email, code, newKey: key('d'), ...change });
  const wrong = { status: 400, body: { error: 'wrong_recovery' } };
  for (const bad of [first, '0000-0000', '', { $ne: '' }]) expect(await recover({ code: bad })).toMatchObject(wrong);
  expect(await recover({ email: freshEmail() })).toMatchObject(wrong);
  expect((await recover({ newKey: 'short' })).status).toBe(400);

  // Typed by hand: small letters, a space instead of the dash. Whoever reads the letter has confirmed the email too.
  const done = await recover({ email: email.toUpperCase(), code: code.toLowerCase().replace('-', ' ') });
  expect(done).toMatchObject({ status: 200, body: { user: { email, verified: 1 } } });
  expect(JSON.stringify(done.body)).not.toMatch(/salt|hash|code/);
  expect((await other.call('GET', '/transactions')).body.items).toHaveLength(1);
  expect((await thief.call('GET', '/transactions')).status).toBe(401);
  expect((await owner.call('GET', '/transactions')).status).toBe(401);
  expect((await owner.call('POST', '/auth/login', { email, key: key() })).status).toBe(401);
  expect((await owner.call('POST', '/auth/login', { email, key: key('d') })).status).toBe(200);
  expect(await recover()).toMatchObject(wrong);

  // A password changed in the settings takes a waiting code away. Three letters an hour.
  await send(email);
  const third = await recoveryCodeOf(email, code);
  expect((await other.call('POST', '/me/password', { key: key('d'), newKey: key('a') })).status).toBe(204);
  expect(await recover({ code: third })).toMatchObject(wrong);
  expect((await send(email)).status).toBe(429);
});

test('a code for a new password: used twice at once, too late, and for an email somebody else has taken', async ({ playwright }) => {
  const a = await client(playwright);
  const email = await a.register();
  await a.call('POST', '/auth/recover/send', { email });
  const code = await recoveryCodeOf(email);
  const race = await Promise.all(['e', 'f'].map((letter) => a.call('POST', '/auth/recover', { email, code, newKey: key(letter) })));
  expect(race.map((r) => r.status).sort()).toEqual([200, 400]);

  // `e2e/setup.sql` moves the time for an address that starts with "late-"
  const late = await a.register(`late-${freshEmail()}`);
  await a.call('POST', '/auth/recover/send', { email: late });
  expect(await a.call('POST', '/auth/recover', { email: late, code: await recoveryCodeOf(late), newKey: key('b') })).toMatchObject({ status: 400, body: { error: 'wrong_recovery' } });

  const [stranger, owner] = await Promise.all([client(playwright), client(playwright)]);
  const taken = await stranger.register(`new-${freshEmail()}`);
  await owner.call('POST', '/auth/recover/send', { email: taken });
  expect((await owner.call('POST', '/auth/recover', { email: taken, code: await recoveryCodeOf(taken), newKey: key('b') })).body.user).toMatchObject({ verified: 1, locked: 0 });
  expect((await stranger.call('GET', '/session')).body.user).toBeNull();
});

test('guessing from many addresses is cut off, and a letter still opens the account', async ({ playwright }) => {
  const a = await client(playwright);
  const email = await a.register();
  const from = (ip: string, seed = 'b') => a.call('POST', '/auth/login', { email, key: key(seed) }, { 'cf-connecting-ip': ip });
  // The addresses of one connection count as one
  for (let i = 1; i <= 10; i++) expect((await from(`2001:db8:1:1::${i}`)).status).toBe(401);
  expect(await from('2001:db8:1:1:ffff::1')).toMatchObject({ status: 429, body: { error: 'too_many_attempts' } });
  // Another connection has tries of its own, until there were a hundred in a day
  for (let i = 0; i < 90; i += 10) {
    const answers = await Promise.all(Array.from({ length: 10 }, (_, n) => from(`2001:db8:2:${i + n}::1`)));
    expect(answers.map(({ status }) => status)).toEqual(Array(10).fill(401));
  }
  expect(await from('2001:db8:3::1', 'a')).toMatchObject({ status: 429, body: { error: 'account_paused' } });
  await a.call('POST', '/auth/recover/send', { email });
  expect((await a.call('POST', '/auth/recover', { email, code: await recoveryCodeOf(email), newKey: key('c') })).status).toBe(200);
  expect((await from('2001:db8:3::1', 'c')).status).toBe(200);
});

// There is only one admin, so these run one after another.
test.describe('admin', () => {
test.describe.configure({ mode: 'default' });

});

test('a name is kept as it was typed', async ({ playwright }) => {
  const a = await client(playwright);
  const { user } = (await a.call('POST', '/auth/register', { name: 'Sherzod', lastName: "G'aniyev", email: freshEmail(), key: key() })).body;
  expect(user).toMatchObject({ name: 'Sherzod', lastName: "G'aniyev" });
  const save = async (body: object) => (await a.call('PATCH', '/me', body)).body.user;
  expect(await save({ lastName: 'O‘ktamov' })).toMatchObject({ name: 'Sherzod', lastName: 'O‘ktamov' });
  expect(await save({ name: 'Шерзод' })).toMatchObject({ name: 'Шерзод', lastName: 'O‘ktamov' });
  expect(await save({ name: 'Charles', lastName: "O'Brien" })).toMatchObject({ name: 'Charles', lastName: "O'Brien" });
});

test('a record sent twice is kept once, and nobody can take the id of another', async ({ playwright }) => {
  const [a, b] = await Promise.all([client(playwright), client(playwright)]);
  await Promise.all([a.register(), b.register()]);
  const id = crypto.randomUUID();
  expect(await a.call('POST', '/transactions', record({ id }))).toMatchObject({ status: 201, body: { transaction: { id } } });
  // The answer was lost, and the person changed the sum before trying again.
  expect((await a.call('POST', '/transactions', record({ id, amount: 700, note: 'Lunch' }))).status).toBe(201);
  expect((await a.call('GET', '/transactions?q=lunch')).body).toMatchObject({ items: [{ id, amount: 700 }], total: { count: 1, amount: 700 } });
  expect((await a.call('GET', '/transactions')).body.total.count).toBe(1);

  expect((await b.call('POST', '/transactions', record({ id, amount: 1 }))).status).toBe(400);
  expect((await b.call('GET', '/transactions')).body.items).toEqual([]);
  expect((await a.call('GET', '/transactions')).body.items).toMatchObject([{ amount: 700 }]);
  // An id of another shape is not used.
  expect((await a.call('POST', '/transactions', record({ id: 'x' }))).body.transaction.id).not.toBe('x');
});

test('names that are too long are refused, also when they are changed', async ({ playwright }) => {
  const a = await client(playwright);
  const register = (body: object) => a.call('POST', '/auth/register', { name: 'Test', email: freshEmail(), key: key(), ...body });
  expect(await register({ name: 'q'.repeat(9000) })).toMatchObject({ status: 400, body: { error: 'too_long', field: 'name' } });
  expect(await register({ lastName: 'q'.repeat(61) })).toMatchObject({ status: 400, body: { error: 'too_long', field: 'lastName' } });
  await a.register();
  expect(await a.call('PATCH', '/me', { lastName: 'ё'.repeat(61) })).toMatchObject({ status: 400, body: { error: 'too_long' } });
});

test('search engines get a map of the site and pages that explain themselves', async ({ request }) => {
  const map = await request.get('/sitemap.xml');
  expect(map.headers()['content-type']).toMatch(/xml/);
  const addresses = [...(await map.text()).matchAll(/<loc>https:\/\/pulsora\.uz(.*?)<\/loc>/g)].map((match) => match[1]!);
  expect(addresses).toEqual(['/', '/register', '/privacy']);
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap: https://pulsora.uz/sitemap.xml');
  const titles = new Set<string>();
  for (const path of addresses) {
    const page = await (await request.get(path)).text();
    expect(page).toContain(`<link rel="canonical" href="https://pulsora.uz${path}" />`);
    expect(page.match(/<h1>/g)).toHaveLength(1);
    expect(page.match(/<meta name="description"/g)).toHaveLength(1);
    expect(page).not.toMatch(/<!--(head|text)-->/);
    titles.add(/<title>(.*?)<\/title>/.exec(page)![1]!);
  }
  expect(titles.size).toBe(3);
  const data = JSON.parse(/ld\+json">(.*?)<\/script>/.exec(await (await request.get('/')).text())![1]!);
  expect(data).toMatchObject({ '@type': 'WebApplication', url: 'https://pulsora.uz/', offers: { price: '0' } });
});

test('clearing the data takes records and cards, and leaves the account and other people alone', async ({ playwright }) => {
  const [a, b] = await Promise.all([client(playwright), client(playwright)]);
  await Promise.all([a.register(), b.register()]);
  for (const who of [a, b]) {
    expect((await who.call('PUT', '/wallets/humo', { balance: 100_000, from: 0, currency: 'UZS' })).status).toBe(204);
    expect((await who.call('POST', '/transactions', record({ wallet: 'humo' }))).status).toBe(201);
  }
  const categories = (await a.call('GET', '/categories')).body.categories.length;
  expect(await a.call('DELETE', '/me/data', { key: key('c') })).toMatchObject({ status: 400, body: { error: 'wrong_password' } });
  expect((await a.call('GET', '/transactions')).body.items).toHaveLength(1);
  expect((await a.call('DELETE', '/me/data', { key: key() })).status).toBe(204);
  expect((await a.call('GET', '/transactions')).body.items).toHaveLength(0);
  expect((await a.call('GET', '/wallets')).body.wallets).toMatchObject([{ id: 'cash', balance: 0 }]);
  expect((await a.call('GET', '/categories')).body.categories).toHaveLength(categories);
  expect((await b.call('GET', '/transactions')).body.items).toHaveLength(1);
  expect((await b.call('GET', '/wallets')).body.wallets).toHaveLength(2);
});

test('cash and cards are counted apart, and a sum set by hand changes no records', async ({ playwright }) => {
  const [a, b] = await Promise.all([client(playwright), client(playwright)]);
  await Promise.all([a.register(), b.register()]);
  const sums = async (who = a) => Object.fromEntries((await who.call('GET', '/wallets')).body.wallets.map((wallet: { kind: string; balance: number }) => [wallet.kind, wallet.balance]));
  const set = (kind: string, balance: unknown, from: number, currency = 'UZS') => a.call('PUT', `/wallets/${kind}`, { balance, from, currency });
  expect(await sums()).toEqual({ cash: 0 });

  // A card has to be added before a record can use it.
  expect(await a.call('POST', '/transactions', record({ wallet: 'humo' }))).toMatchObject({ status: 400, body: { error: 'wallet_not_found' } });
  expect((await set('humo', 100_000, 0)).status).toBe(204);
  const spent = (await a.call('POST', '/transactions', record({ wallet: 'humo' }))).body.transaction;
  expect(spent.wallet).toBe('humo');
  await a.call('POST', '/transactions', record({ type: 'income', amount: 70_000 }));
  expect(await sums()).toEqual({ cash: 70_000, humo: 95_000 });

  // The sum on the screen was out of date, the currency is another one, the sum is not a sum.
  expect(await set('humo', 1, 100_000)).toMatchObject({ status: 409, body: { error: 'balance_changed' } });
  expect(await set('humo', 1, 95_000, 'USD')).toMatchObject({ status: 409, body: { error: 'currency_changed' } });
  for (const bad of [1.5, '5', null, 1e15]) expect((await set('humo', bad, 95_000)).status).toBe(400);
  expect((await set('amex', 1, 0)).status).toBe(404);

  expect((await set('humo', -20_000, 95_000)).status).toBe(204);
  expect(await sums()).toEqual({ cash: 70_000, humo: -20_000 });
  const totals = async () => (await a.call('GET', `/summary?view=month&period=${today.slice(0, 7)}&today=${today}`)).body.allTime;
  expect(await totals()).toEqual({ income: 70_000, expense: 5000 });

  // Another currency and back again gives the same sums.
  await a.call('PATCH', '/me', { currency: 'USD' });
  expect((await sums()).humo).toBeLessThan(0);
  await a.call('PATCH', '/me', { currency: 'UZS' });
  expect(await sums()).toEqual({ cash: 70_000, humo: -20_000 });

  // The lists say how much was cash and how much each card, and show one of them alone.
  expect((await a.call('GET', '/transactions?type=expense')).body).toMatchObject({ total: { count: 1, amount: 5000 }, wallets: [{ id: 'humo', amount: 5000 }] });
  expect((await a.call('GET', '/transactions?type=expense&wallet=cash')).body).toMatchObject({ items: [], total: { count: 0, amount: 0 }, wallets: [] });
  expect((await a.call('GET', '/transactions?type=expense&wallet=card')).body).toMatchObject({ total: { count: 1, amount: 5000 }, wallets: [{ id: 'humo', amount: 5000 }] });
  expect((await a.call('GET', '/transactions?wallet=amex')).status).toBe(400);

  // A page opened before wallets existed sends none: the record stays where it was.
  expect((await a.call('PUT', `/transactions/${spent.id}`, record({ note: 'old page' }))).body.transaction.wallet).toBe('humo');

  // A card gets a name; not when the sum was out of date.
  const edit = (from: number, change: object) => a.call('PUT', '/wallets/humo', { balance: -20_000, from, currency: 'UZS', ...change });
  expect((await edit(1, { name: 'Salary' })).body.error).toBe('balance_changed');
  expect((await edit(-20_000, { name: 'x'.repeat(25) })).body.error).toBe('too_long');
  expect((await edit(-20_000, { name: ' Salary ' })).status).toBe(204);
  expect((await a.call('GET', '/wallets')).body.wallets).toMatchObject([{ kind: 'cash' }, { kind: 'humo', name: 'Salary', balance: -20_000, count: 1 }]);

  // Another person sees none of it and cannot touch it.
  expect(await sums(b)).toEqual({ cash: 0 });
  expect((await b.call('DELETE', '/wallets/humo')).status).toBe(404);

  // A removed card takes its money away; its records stay, and cash does not change.
  expect((await a.call('DELETE', '/wallets/cash')).status).toBe(404);
  expect((await a.call('DELETE', '/wallets/humo')).status).toBe(204);
  expect(await sums()).toEqual({ cash: 70_000 });
  expect(await totals()).toEqual({ income: 70_000, expense: 5000 });
});

test('a card counts in a currency of its own', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const visa = async () => (await a.call('GET', '/wallets')).body.wallets.find((wallet: { kind: string }) => wallet.kind === 'visa');
  const put = (kind: string, data: object) => a.call('PUT', `/wallets/${kind}`, data);
  expect((await put('visa', { balance: 120_000_000, from: 0, currency: 'UZS' })).status).toBe(204);
  expect((await put('visa', { balance: 10_000, from: 120_000_000, currency: 'UZS', into: 'USD' })).status).toBe(204);
  expect(await visa()).toMatchObject({ currency: 'USD', own: 10_000, balance: 120_000_000 });
  // Cash stays in the currency of the person, and a page that has not seen the change is refused.
  expect((await put('cash', { balance: 1, from: 0, currency: 'UZS', into: 'USD' })).status).toBe(400);
  expect((await put('visa', { balance: 1, from: 120_000_000, currency: 'UZS' })).body.error).toBe('currency_changed');

  const { id: categoryId } = await a.category('expense', 'debtExpense');
  const record = { type: 'expense', amount: 500, categoryId, note: '', date: new Date().toISOString().slice(0, 10), wallet: 'visa', currency: 'USD' };
  const { transaction } = (await a.call('POST', '/transactions', record)).body;
  expect(transaction).toMatchObject({ amount: 6_000_000, currency: 'UZS', walletAmount: 500 });
  expect(await visa()).toMatchObject({ own: 9500 });

  // The currency of the person changes and comes back; the card does not notice.
  await a.call('PATCH', '/me', { currency: 'USD' });
  expect(await visa()).toMatchObject({ own: 9500, balance: 9500 });
  await a.call('PATCH', '/me', { currency: 'UZS' });
  expect(await visa()).toMatchObject({ own: 9500, balance: 114_000_000 });

  expect((await a.call('DELETE', '/wallets/visa')).status).toBe(204);
  expect((await a.call('GET', '/wallets')).body.wallets).toMatchObject([{ kind: 'cash', balance: 0 }]);
});

test('a small change of a sum in the currency of the card is kept when the currency of the person changes', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  expect((await a.call('PATCH', '/me', { currency: 'USD' })).status).toBe(200);
  expect((await a.call('PUT', '/wallets/humo', { balance: 0, from: 0, currency: 'USD', into: 'UZS' })).status).toBe(204);
  const { transaction } = (await a.call('POST', '/transactions', record({ amount: 100_000, wallet: 'humo', currency: 'UZS' }))).body;
  // 1000 and 1010 sum are both 8 cents.
  const changed = await a.call('PUT', `/transactions/${transaction.id}`, record({ amount: 101_000, wallet: 'humo', currency: 'UZS' }));
  expect(changed.body.transaction).toMatchObject({ amount: transaction.amount, walletAmount: 101_000 });

  await a.call('PATCH', '/me', { currency: 'UZS' });
  expect((await a.call('GET', '/transactions')).body.items).toMatchObject([{ amount: 101_000, currency: 'UZS', walletAmount: 101_000 }]);
});

test('a wallet knows the last day money came in', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const put = (balance: number, from: number, date?: unknown) => a.call('PUT', '/wallets/humo', { balance, from, currency: 'UZS', date });
  const humo = async () => (await a.call('GET', '/wallets')).body.wallets.find((one: { id: string }) => one.id === 'humo');
  expect((await put(1000, 0, '2025-03-10')).status).toBe(204);
  expect(await humo()).toMatchObject({ date: '2025-03-10' });
  // Pages opened before the change send no date.
  expect((await put(900, 1000)).status).toBe(204);
  expect(await humo()).toMatchObject({ balance: 900, date: '2025-03-10' });
  for (const wrong of ['2025-02-30', 5]) expect((await put(900, 900, wrong)).body).toMatchObject({ error: 'invalid_date', field: 'date' });
  const record = { amount: 300, note: '', wallet: 'humo', currency: 'UZS' };
  const food = await a.category('expense', 'food');
  const salary = await a.category('income', 'salary');
  await a.call('POST', '/transactions', { ...record, type: 'expense', categoryId: food.id, date: '2025-05-01' });
  expect(await humo()).toMatchObject({ date: '2025-03-10' });
  await a.call('POST', '/transactions', { ...record, type: 'income', categoryId: salary.id, date: '2025-04-01' });
  expect(await humo()).toMatchObject({ balance: 900, date: '2025-04-01' });
  // The day chosen by hand stands, even before that income.
  expect((await put(900, 900, '2999-01-01')).body).toMatchObject({ error: 'date_in_future', field: 'date' });
  expect((await put(900, 900, '2025-02-01')).status).toBe(204);
  expect(await humo()).toMatchObject({ date: '2025-02-01' });
});

test('categories say how much an expense is needed', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const food = await a.category('expense', 'food');
  const salary = await a.category('income', 'salary');
  expect(food).toMatchObject({ need: 'need' });
  expect(salary.need).toBeNull();
  const record = { amount: 300, note: '', date: '2025-05-01', currency: 'UZS', type: 'expense', categoryId: food.id };
  await a.call('POST', '/transactions', record);
  expect((await a.call('GET', '/transactions?type=expense&need=need')).body.items).toHaveLength(1);
  expect((await a.call('GET', '/transactions?type=expense&need=want')).body.items).toHaveLength(0);
  expect((await a.call('GET', '/transactions?need=other')).status).toBe(400);
  // Chosen by hand, one expense goes its own way.
  const { id } = (await a.call('POST', '/transactions', { ...record, amount: 500, need: 'want' })).body.transaction;
  expect((await a.call('GET', '/summary?view=month&period=2025-05&today=2025-05-02')).body.needs.sort((x: { amount: number }, y: { amount: number }) => x.amount - y.amount))
    .toEqual([{ need: 'need', amount: 300 }, { need: 'want', amount: 500 }]);
  expect((await a.call('GET', '/transactions?need=want')).body.items).toMatchObject([{ id, need: 'want' }]);
  // Pages opened before this send none, and it stays.
  expect((await a.call('PUT', `/transactions/${id}`, { ...record, amount: 500 })).body.transaction.need).toBe('want');
  expect((await a.call('PUT', `/transactions/${id}`, { ...record, amount: 500, need: 'no' })).status).toBe(400);
  expect((await a.call('PUT', `/transactions/${id}`, { ...record, type: 'income', categoryId: salary.id })).body.transaction.need).toBeNull();
});

test('there may be several cards of one kind, each counted apart', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const put = (id: string, balance: number, name?: string) => a.call('PUT', `/wallets/${id}`, { balance, from: 0, currency: 'UZS', name });
  for (const id of ['uzum-2', 'uzum', 'humo']) expect((await put(id, 1000, id === 'uzum-2' ? 'Salary' : undefined)).status).toBe(204);
  for (const id of ['cash-2', 'uzum-1', 'uzum-10', 'amex']) expect((await put(id, 1000)).status).toBe(404);
  const { id: categoryId } = await a.category('expense', 'food');
  const record = { type: 'expense', amount: 300, categoryId, note: '', date: new Date().toISOString().slice(0, 10), wallet: 'uzum-2', currency: 'UZS' };
  expect((await a.call('POST', '/transactions', record)).body.transaction.wallet).toBe('uzum-2');
  expect((await a.call('GET', '/wallets')).body.wallets).toMatchObject([
    { id: 'cash', balance: 0 }, { id: 'humo', balance: 1000 }, { id: 'uzum', kind: 'uzum', balance: 1000 }, { id: 'uzum-2', kind: 'uzum', name: 'Salary', balance: 700 },
  ]);
  expect((await a.call('GET', '/transactions?wallet=uzum')).body.items).toHaveLength(0);
  expect((await a.call('DELETE', '/wallets/uzum-2')).status).toBe(204);
  expect((await a.call('GET', '/wallets')).body.wallets).toMatchObject([{ id: 'cash', balance: 0 }, { id: 'humo' }, { id: 'uzum', balance: 1000 }]);
});

test('a card changed from two places at once keeps an exact sum', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const put = (balance: number, from: number) => a.call('PUT', '/wallets/humo', { balance, from, currency: 'UZS' });
  await put(100_000, 0);
  // Only the first of these was made with the sum that is there.
  const answers = await Promise.all([1, 2, 3, 4, 5].map((n) => put(100_000 + n, 100_000)));
  expect(answers.map(({ status }) => status).sort()).toEqual([204, 409, 409, 409, 409]);
  const humo = async () => (await a.call('GET', '/wallets')).body.wallets.find((one: { id: string }) => one.id === 'humo').balance;
  const before = await humo();
  const added = await Promise.all(Array.from({ length: 20 }, () => a.call('POST', '/transactions', record({ wallet: 'humo', amount: 7 }))));
  expect(added.map(({ status }) => status)).toEqual(Array(20).fill(201));
  expect(await humo()).toBe(before - 140);
  // The card goes away while records are still being written to it: none of them is lost, none is left without a place.
  const [removed, ...late] = await Promise.all([a.call('DELETE', '/wallets/humo'), ...Array.from({ length: 10 }, () => a.call('POST', '/transactions', record({ wallet: 'humo', amount: 7 })))]);
  expect(removed!.status).toBe(204);
  const kept = late.filter(({ status }) => status === 201).length;
  const { wallets } = (await a.call('GET', '/wallets')).body;
  expect(wallets.map(({ id }: { id: string }) => id)).toEqual(['cash']);
  expect((await a.call('GET', '/transactions')).body.total).toEqual({ count: 20 + kept, amount: (20 + kept) * 7 });
});

test('money moves between wallets and is neither income nor an expense', async ({ playwright }) => {
  const [a, b] = [await client(playwright), await client(playwright)];
  await a.register();
  await b.register();
  const own = async () => Object.fromEntries((await a.call('GET', '/wallets')).body.wallets.map((wallet: { id: string; own: number }) => [wallet.id, wallet.own]));
  const set = (id: string, balance: number, from: number, currency = 'UZS', into = currency) => a.call('PUT', `/wallets/${id}`, { balance, from, currency, into });
  await set('cash', 10_000_000, 0);
  await set('humo', 5_000_000, 0);
  await set('visa', 10_000, 0, 'UZS', 'USD');
  const id = crypto.randomUUID();
  const move = (change: object = {}) => ({ from: 'cash', to: 'humo', amount: 3_000_000, currency: 'UZS', receivedCurrency: 'UZS', date: today, note: 'Mine', ...change });

  // Sent twice, moved once.
  expect((await a.call('POST', '/transfers', move({ id }))).status).toBe(201);
  expect((await a.call('POST', '/transfers', move({ id }))).status).toBe(200);
  expect(await own()).toEqual({ cash: 7_000_000, humo: 8_000_000, visa: 10_000 });
  expect((await a.call('GET', `/summary?view=month&period=${today.slice(0, 7)}&today=${today}`)).body.allTime).toEqual({ income: 0, expense: 0 });
  expect((await a.call('GET', '/transactions')).body.items).toEqual([]);
  expect((await a.call('GET', '/transactions?transfers=1&q=MINE')).body.items).toMatchObject([{ id, type: 'transfer', amount: 3_000_000, from: { wallet: 'cash' }, to: { wallet: 'humo' } }]);

  // Another currency: what arrived is said by the person.
  expect((await a.call('POST', '/transfers', move({ to: 'visa', receivedCurrency: 'USD' }))).body).toEqual({ error: 'amount_required', field: 'received' });
  expect((await a.call('POST', '/transfers', move({ to: 'visa', amount: 1_200_000, receivedCurrency: 'USD', received: 95 }))).status).toBe(201);
  expect(await own()).toEqual({ cash: 5_800_000, humo: 8_000_000, visa: 10_095 });
  for (const [change, status] of [[{ to: 'cash' }, 400], [{ to: 'uzum' }, 400], [{ amount: 0 }, 400], [{ date: '2999-01-01' }, 400], [{ currency: 'USD' }, 409]] as const) {
    expect((await a.call('POST', '/transfers', move(change))).status).toBe(status);
  }

  // Changed, and the currency of the person there and back: every sum is exact.
  expect((await a.call('PUT', `/transfers/${id}`, move({ from: 'humo', to: 'cash', amount: 1_000_000 }))).status).toBe(200);
  const before = { cash: 9_800_000, humo: 4_000_000, visa: 10_095 };
  expect(await own()).toEqual(before);
  await a.call('PATCH', '/me', { currency: 'EUR' });
  await a.call('PATCH', '/me', { currency: 'UZS' });
  expect(await own()).toEqual(before);

  // Nobody else reaches it, and a removed card takes only its own side with it.
  expect((await b.call('DELETE', `/transfers/${id}`)).status).toBe(404);
  expect((await b.call('PUT', `/transfers/${id}`, move())).status).toBe(404);
  expect((await a.call('DELETE', '/wallets/humo')).status).toBe(204);
  expect(await own()).toEqual({ cash: 9_800_000, visa: 10_095 });
  expect((await a.call('PUT', `/transfers/${id}`, move())).status).toBe(400);
  expect((await a.call('DELETE', `/transfers/${id}`)).status).toBe(204);
  expect(await own()).toEqual({ cash: 8_800_000, visa: 10_095 });
});

test('a removed card leaves the other end of its transfers, whichever way the money went', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  for (const id of ['humo', 'visa']) await a.call('PUT', `/wallets/${id}`, { balance: 0, from: 0, currency: 'UZS' });
  const move = (from: string, to: string, amount: number) =>
    a.call('POST', '/transfers', { from, to, amount, currency: 'UZS', receivedCurrency: 'UZS', date: today });
  for (const [from, to, amount] of [['cash', 'humo', 500], ['humo', 'cash', 200], ['humo', 'visa', 30]] as const) expect((await move(from, to, amount)).status).toBe(201);
  await a.call('DELETE', '/wallets/humo');
  const wallets = async () => (await a.call('GET', '/wallets')).body.wallets.map(({ id, own }: { id: string; own: number }) => [id, own]);
  expect(await wallets()).toEqual([['cash', -300], ['visa', 30]]);
  // A new card of the same kind does not inherit them, and what has no end left is gone
  await a.call('PUT', '/wallets/humo', { balance: 0, from: 0, currency: 'UZS' });
  expect(await wallets()).toEqual([['cash', -300], ['humo', 0], ['visa', 30]]);
  await a.call('DELETE', '/wallets/visa');
  expect((await a.call('GET', '/transactions?transfers=1')).body.items).toHaveLength(2);
});

test('a transfer deleted on one device while another changes it does not come back', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  await a.call('PUT', '/wallets/humo', { balance: 0, from: 0, currency: 'UZS' });
  const move = { from: 'cash', to: 'humo', amount: 500, currency: 'UZS', receivedCurrency: 'UZS', date: today };
  await Promise.all(Array.from({ length: 25 }, async () => {
    const id = crypto.randomUUID();
    await a.call('POST', '/transfers', { ...move, id });
    const [changed, removed] = await Promise.all([a.call('PUT', `/transfers/${id}`, { ...move, amount: 900 }), a.call('DELETE', `/transfers/${id}`)]);
    expect([200, 404]).toContain(changed.status);
    expect(removed.status).toBe(204);
  }));
  expect((await a.call('GET', '/transactions?transfers=1')).body.items).toEqual([]);
  expect((await a.call('GET', '/wallets')).body.wallets.map((wallet: { own: number }) => wallet.own)).toEqual([0, 0]);
});

test('an email is confirmed with a code from a letter', async ({ playwright }) => {
  const [a, b] = [await client(playwright), await client(playwright)];
  expect((await a.call('POST', '/me/verify/send')).status).toBe(401);
  const email = await a.register(`old-${freshEmail()}`);
  const other = await b.register(`old-${freshEmail()}`);
  expect((await a.call('GET', '/session')).body.user).toMatchObject({ verified: 0, locked: 0 });
  // Nobody confirms themselves
  expect((await a.call('PATCH', '/me', { verified: 1 })).body.user.verified).toBe(0);

  await a.call('PATCH', '/me', { locale: 'ru' });
  expect((await a.call('POST', '/me/verify/send')).status).toBe(204);
  const old = await codeOf(email);
  expect((await letter(email))!.subject).toBe(`${old} — ваш код Pulsora`);
  expect((await a.call('POST', '/me/verify/send')).status).toBe(204);
  const code = await codeOf(email);
  await b.call('POST', '/me/verify/send');
  const wrong = { status: 400, body: { error: 'wrong_verify_code', field: 'code' } };
  expect(await a.call('POST', '/me/verify', { code: 'abc' })).toMatchObject({ status: 400, body: { error: 'verify_code_shape' } });
  // A new code replaces the old one, and a code is good only for its own account
  if (old !== code) expect(await a.call('POST', '/me/verify', { code: old })).toMatchObject(wrong);
  if (code !== (await codeOf(other))) expect(await b.call('POST', '/me/verify', { code })).toMatchObject(wrong);
  const done = await a.call('POST', '/me/verify', { code });
  expect(done.body.user).toMatchObject({ email, verified: 1 });
  expect(JSON.stringify(done.body)).not.toContain('hash');
  expect((await a.call('GET', '/session')).body.user.verified).toBe(1);

  // Five tries at guessing, three letters an hour
  for (let i = 0; i < 4; i++) await b.call('POST', '/me/verify', { code: '000000' });
  expect((await b.call('POST', '/me/verify', { code: await codeOf(other) })).status).toBe(429);
  await b.call('POST', '/me/verify/send');
  await b.call('POST', '/me/verify/send');
  expect((await b.call('POST', '/me/verify/send')).status).toBe(429);

  const c = await client(playwright);
  await c.register(`bounce-${freshEmail()}`);
  expect(await c.call('POST', '/me/verify/send')).toMatchObject({ status: 503, body: { error: 'mail_unavailable' } });
  // A code that is over (e2e/setup.sql)
  const d = await client(playwright);
  const slow = await d.register(`slow-${freshEmail()}`);
  await d.call('POST', '/me/verify/send');
  expect(await d.call('POST', '/me/verify', { code: await codeOf(slow) })).toMatchObject(wrong);
});

test('a new account is closed until its email is confirmed', async ({ playwright }) => {
  const a = await client(playwright);
  const email = await a.register(`new-${freshEmail()}`);
  expect((await a.call('GET', '/session')).body.user).toMatchObject({ verified: 0, locked: 1 });
  for (const [method, path] of [['GET', '/transactions'], ['POST', '/transactions'], ['GET', '/categories'], ['GET', '/wallets'], ['POST', '/transfers'], ['GET', `/summary?view=month&period=2026-12&today=${today}`], ['PATCH', '/me'], ['POST', '/me/password'], ['PUT', '/me/photo'], ['GET', '/photos/x'], ['GET', '/admin']] as const) {
    expect(await a.call(method, path), `${method} ${path}`).toMatchObject({ status: 403, body: { error: 'unverified' } });
  }
  // Signing in again does not get around it
  await a.call('POST', '/auth/logout');
  expect((await a.call('POST', '/auth/login', { email, key: key() })).body.user.locked).toBe(1);
  expect((await a.call('GET', '/transactions')).status).toBe(403);
  await a.call('POST', '/me/verify/send');
  expect((await a.call('POST', '/me/verify', { code: await codeOf(email) })).body.user).toMatchObject({ verified: 1, locked: 0 });
  expect((await a.call('GET', '/transactions')).status).toBe(200);
});

test('the device counts the same as the server, with changes made without the internet too', async ({ playwright }) => {
  const a = await client(playwright);
  const email = await a.register();
  const [food, salary] = [await a.category('expense', 'food'), await a.category('income', 'salary')];
  const [lent, returned] = [await a.category('expense', 'debtLent'), await a.category('income', 'debtReturned')];
  const month = today.slice(0, 7);
  const last = `${Number(today.slice(0, 4)) - 1}-12-05`;
  expect((await a.call('PUT', '/wallets/visa', { balance: 50000, from: 0, currency: 'UZS', into: 'USD', name: 'Trips' })).status).toBe(204);
  expect((await a.call('PUT', '/wallets/humo', { balance: 700000, from: 0, currency: 'UZS' })).status).toBe(204);
  for (const sent of [record({ amount: 90000, categoryId: lent.id, person: 'Ali', due: today }), record({ type: 'income', amount: 20000, categoryId: returned.id, person: 'ali' })]) {
    expect((await a.call('POST', '/transactions', { ...sent, rev: crypto.randomUUID() })).status).toBe(201);
  }
  expect((await a.call('PUT', `/repeats/${crypto.randomUUID()}`, { ...record({ categoryId: food.id }), currency: 'UZS', every: 'month', next: today })).status).toBe(204);
  expect((await a.call('PUT', `/goals/${crypto.randomUUID()}`, { name: 'Car', icon: 'car', target: 100, saved: 5, currency: 'USD' })).status).toBe(204);
  for (let i = 0; i < 3; i++) expect((await a.call('POST', '/transactions', record({ amount: 2500, categoryId: food.id, note: 'Bus' }))).status).toBe(201);
  const ids = Array.from({ length: 8 }, () => crypto.randomUUID());
  for (const [index, change] of [
    { type: 'income', amount: 900000, categoryId: salary.id, date: `${month}-01`, note: 'Oylik MAOŞ' }, { amount: 12000, categoryId: food.id },
    { amount: 333, categoryId: food.id, wallet: 'visa', currency: 'USD', need: 'want' }, { amount: 4500, date: last, wallet: 'humo' },
  ].entries()) expect((await a.call('POST', '/transactions', { ...record({ currency: 'UZS', ...change }), id: ids[index] })).status).toBe(201);
  const move = { from: 'humo', to: 'visa', amount: 120000, received: 10, currency: 'UZS', receivedCurrency: 'USD', note: 'Trip', date: today };
  expect((await a.call('POST', '/transfers', { ...move, id: ids[4] })).status).toBe(201);

  const paths = [
    '/categories', '/wallets', '/me/rates', '/debts', '/repeats', '/goals', `/frequent?today=${today}`, '/transactions?q=ali', ...['month', 'year'].map((view) => `/summary?view=${view}&period=${today.slice(0, view === 'month' ? 7 : 4)}&today=${today}`),
    `/summary?view=range&period=${last}_${today}&today=${today}`, '/transactions?limit=15&transfers=1', '/transactions?transfers=1&q=trip', '/transactions?transfers=all&q=maoş',
    `/transactions?type=expense&from=${month}-01&to=${today}`, '/transactions?wallet=card', '/transactions?category=none', '/transactions?need=want', `/transactions?q=zzz&matching=${food.id}`,
  ];
  // Sums that are equal may come in any order, and the moment a record was made differs by the way to the server.
  const steady = (body: unknown): unknown => JSON.parse(JSON.stringify(body, (key, value) => (['categories', 'needs', 'wallets'].includes(key) && Array.isArray(value)
    ? value.map((one) => JSON.stringify(steady(one))).sort() : ['usedAt', 'nextCursor'].includes(key) ? Boolean(value) : value)));
  const compare = async (copy: Copy) => {
    for (const path of paths) expect(steady(answerFrom(copy, path)), path).toEqual(steady((await a.call('GET', path)).body));
  };
  const copy = (await a.call('GET', '/copy')).body as Copy;
  expect(copy.user.email).toBe(email);
  await compare(copy);

  // Pages follow one another without a gap.
  const first = answerFrom(copy, '/transactions?limit=2&transfers=1') as { items: { id: string }[]; nextCursor: string };
  const rest = `/transactions?limit=50&transfers=1&cursor=${encodeURIComponent(first.nextCursor)}`;
  const second = answerFrom(copy, rest) as typeof first;
  expect((await a.call('GET', rest)).body).toEqual(second);
  expect(new Set([...first.items, ...second.items].map(({ id }) => id)).size).toBe(10);

  const changes: Omit<Change, 'at'>[] = [
    { method: 'POST', path: '/transactions', body: { ...record({ amount: 777, categoryId: food.id, wallet: 'visa', note: 'offline' }), currency: 'USD', id: ids[5] } },
    { method: 'POST', path: '/transactions', body: { ...record({ type: 'income', amount: 40000, categoryId: salary.id, wallet: 'humo' }), currency: 'UZS', id: ids[6] } },
    { method: 'PUT', path: `/transactions/${ids[1]}`, body: { ...record({ amount: 200, wallet: 'visa', need: 'must' }), currency: 'USD' } },
    { method: 'PUT', path: `/transactions/${ids[2]}`, body: { ...record({ amount: 333, categoryId: food.id, wallet: 'visa', need: 'need', date: `${month}-01` }), currency: 'USD' } },
    { method: 'DELETE', path: `/transactions/${ids[3]}` },
    { method: 'PUT', path: `/transfers/${ids[4]}`, body: { ...move, from: 'cash', to: 'humo', amount: 5000, received: null, receivedCurrency: 'UZS' } },
    { method: 'POST', path: '/transfers', body: { ...move, from: 'visa', to: 'cash', amount: 250, received: 30001, currency: 'USD', receivedCurrency: 'UZS', id: ids[7] } },
  ];
  const now = Date.now();
  const waiting = changes.map((change, index) => ({ ...change, at: now + index }));
  const changed = withChanges(copy, waiting);
  for (const { method, path, body } of changes) expect((await a.call(method, path, body)).status, path).toBeLessThan(300);
  await compare(changed);
  // Sent once more, as after a lost answer: nothing is counted twice, on either side.
  for (const { method, path, body } of changes) await a.call(method, path, body);
  await compare(withChanges(changed, waiting));
});

test('a change made on top of an older version is refused, and one sent again is not', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  await a.call('PUT', '/wallets/humo', { balance: 100, from: 0, currency: 'UZS' });
  const [one, two, three] = Array.from({ length: 3 }, () => crypto.randomUUID());
  const move = { from: 'cash', to: 'humo', amount: 5, received: null, currency: 'UZS', receivedCurrency: 'UZS', note: '', date: today };
  for (const [path, body] of [['/transactions', record()], ['/transfers', move]] as const) {
    const id = crypto.randomUUID();
    expect((await a.call('POST', path, { ...body, id, rev: one })).status).toBe(201);
    const put = (more: object) => a.call('PUT', `${path}/${id}`, { ...body, ...more });
    expect((await put({ seen: one, rev: two, note: 'first' })).status).toBe(200);
    expect((await put({ seen: one, rev: two, note: 'first' })).status).toBe(200);
    expect(await put({ seen: one, rev: three, note: 'late' })).toMatchObject({ status: 409, body: { error: 'record_changed' } });
    expect((await a.call('GET', '/transactions?transfers=1')).body.items.find((item: { id: string }) => item.id === id)).toMatchObject({ note: 'first', rev: two });
    // A page opened before there were versions still works.
    expect((await put({ note: 'old page' })).status).toBe(200);
  }
});

test('a record that comes again waits for its day and moves on once', async ({ playwright }) => {
  const [a, b] = await Promise.all([client(playwright), client(playwright)]);
  await Promise.all([a.register(), b.register()]);
  const id = crypto.randomUUID();
  const body = { ...record({ note: 'Rent' }), currency: 'UZS', every: 'month', next: '2026-01-31' };
  expect((await a.call('PUT', `/repeats/${id}`, body)).status).toBe(204);
  expect((await b.call('PUT', `/repeats/${id}`, body)).status).toBe(404);
  expect((await b.call('POST', `/repeats/${id}/next`, { from: '2026-01-31' })).status).toBe(404);
  expect((await b.call('DELETE', `/repeats/${id}`)).status).toBe(404);
  for (let i = 0; i < 2; i++) expect((await a.call('POST', `/repeats/${id}/next`, { from: '2026-01-31' })).status).toBe(204);
  expect((await a.call('GET', '/repeats')).body.repeats).toMatchObject([{ id, next: '2026-02-28', day: 31, note: 'Rent' }]);
  expect((await a.call('GET', '/transactions')).body.items).toEqual([]);
  expect((await a.call('PUT', `/repeats/${id}`, { ...body, every: 'day' })).status).toBe(400);
  expect((await a.call('DELETE', `/repeats/${id}`)).status).toBe(204);
});

test('no more than fifty goals, also when they are sent at the same moment', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const goal = { name: 'Car', icon: 'car', target: 100, saved: 5, currency: 'USD' };
  const answers = await Promise.all(Array.from({ length: 60 }, () => a.call('PUT', `/goals/${crypto.randomUUID()}`, goal)));
  expect(answers.filter(({ status }) => status === 204)).toHaveLength(50);
  expect(answers.filter(({ body }) => body?.error === 'too_many_goals')).toHaveLength(10);
  const [first] = (await a.call('GET', '/goals')).body.goals;
  expect((await a.call('PUT', `/goals/${first.id}`, { ...goal, saved: 6 })).status).toBe(204);
});

test('a goal belongs to one person and is never written over from an older version', async ({ playwright }) => {
  const [a, b] = await Promise.all([client(playwright), client(playwright)]);
  await Promise.all([a.register(), b.register()]);
  const [id, one, two, three] = Array.from({ length: 4 }, () => crypto.randomUUID()) as [string, string, string, string];
  const goal = { name: 'Car', icon: 'car', target: 1000, saved: 0, currency: 'UZS', rev: one };
  for (let i = 0; i < 2; i++) expect((await a.call('PUT', `/goals/${id}`, goal)).status).toBe(204);
  expect((await b.call('PUT', `/goals/${id}`, goal)).status).toBe(404);
  expect((await b.call('DELETE', `/goals/${id}`)).status).toBe(404);
  expect((await b.call('GET', '/goals')).body.goals).toEqual([]);
  // Sent twice after a lost answer, it is put aside once.
  for (let i = 0; i < 2; i++) expect((await a.call('PUT', `/goals/${id}`, { ...goal, saved: 300, rev: two, seen: one })).status).toBe(204);
  expect(await a.call('PUT', `/goals/${id}`, { ...goal, saved: 500, rev: three, seen: one })).toMatchObject({ status: 409, body: { error: 'record_changed' } });
  expect((await a.call('GET', '/goals')).body.goals).toMatchObject([{ id, saved: 300, rev: two }]);
  expect(await a.call('PUT', `/goals/${id}`, { ...goal, saved: -1 })).toMatchObject({ status: 400, body: { error: 'goal_too_little' } });
  // It is only a mark: no record, and the same balance.
  expect((await a.call('GET', '/transactions')).body.items).toEqual([]);
  expect((await a.call('DELETE', `/goals/${id}`)).status).toBe(204);
  // A change from another device does not bring it back.
  expect((await a.call('PUT', `/goals/${id}`, { ...goal, rev: three, seen: two })).status).toBe(404);
});

test('a limit of a category is kept, and stays when the category is changed', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const food = await a.category('expense', 'food');
  const put = (more: object) => a.call('PUT', `/categories/${food.id}`, { name: 'Food', icon: 'paw', color: 'teal', ...more });
  const limit = async () => (await a.call('GET', '/categories')).body.categories.find((one: { id: string }) => one.id === food.id).limit;
  expect(await limit()).toBeNull();
  await put({ limit: 100000, currency: 'UZS' });
  await put({});
  expect(await limit()).toBe(100000);
  expect((await put({ limit: 5, currency: 'USD' })).status).toBe(409);
  await put({ limit: null });
  expect(await limit()).toBeNull();
});

test('a device signs up for notifications only with an address of a browser', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register();
  const device = { endpoint: `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`, p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg', zone: 'Asia/Tashkent' };
  for (let i = 0; i < 2; i++) expect((await a.call('PUT', '/push', device)).status).toBe(204);
  for (const wrong of [{ endpoint: 'https://localhost/x' }, { endpoint: 'http://fcm.googleapis.com/x' }, { p256dh: 'short' }, { auth: 5 }, { zone: 'Nowhere/City' }]) {
    expect((await a.call('PUT', '/push', { ...device, ...wrong })).status, JSON.stringify(wrong)).toBe(400);
  }
  expect((await a.call('DELETE', '/push', { endpoint: device.endpoint })).status).toBe(204);
});

test('only a confirmed account gets a copy for its device', async ({ playwright }) => {
  const a = await client(playwright);
  await a.register(`old-${freshEmail()}`);
  expect(await a.call('GET', '/copy')).toMatchObject({ status: 403, body: { error: 'unverified' } });
});
