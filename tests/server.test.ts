import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { key, LOCAL, server, SITE, today } from './server';

const id = (): string => crypto.randomUUID();
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** A person who is signed in, on a server of their own */
async function person(settings?: Record<string, string>) {
  const app = server(settings);
  const me = app.client();
  const userId = await me.register('ali@example.com');
  const { categories } = (await me.call('GET', '/categories')).body as { categories: { id: string; type: string }[] };
  const [expense, income] = ['expense', 'income'].map((type) => categories.find((one) => one.type === type)!.id) as [string, string];
  const record = <T extends object>(more: T = {} as T) => ({ id: id(), type: 'expense', amount: 1000, currency: 'UZS', categoryId: expense, note: 'Non', date: today, wallet: 'cash', ...more });
  const card = (name: string, balance: number, more: object = {}) => me.call('PUT', `/wallets/${name}`, { balance, from: 0, currency: 'UZS', ...more });
  return { ...app, me, userId, expense, income, record, card };
}

describe('the door of the server', () => {
  it('only our own pages may write, only as JSON, and only over https', async () => {
    const { me, open } = await person();
    expect((await me.call('POST', '/transactions', {}, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await me.call('POST', '/transactions', {}, { 'Content-Type': 'text/plain' })).status).toBe(415);
    expect((await me.call('POST', '/transactions', 'x'.repeat(10_001))).status).toBe(413);
    expect((await open('http://pulsora.uz/api/session')).status).toBe(403);
    expect((await open(`${LOCAL}/api/transactions`, { method: 'POST' })).status).toBe(403);
    // Not JSON, and JSON that is no object
    for (const body of ['{', '[]', 'null']) expect(await me.refused('POST', '/transactions', body)).toEqual([400, 'invalid_request', 'type']);
  });
  it('without a session every private address answers 401', async () => {
    const guest = server().client();
    for (const path of ['/transactions', '/categories', '/summary', '/transfers', '/wallets', '/copy', '/debts', '/repeats', '/goals', '/frequent', '/push/key', '/me/rates', '/me/devices', '/photos/x', '/admin']) {
      expect([path, ...(await guest.refused('GET', path))]).toEqual([path, 401, 'signed_out']);
    }
    expect((await guest.call('GET', '/session')).body).toEqual({ user: null });
    expect(await guest.refused('GET', '/nothing')).toEqual([404, 'not_found']);
  });
  it('a failure gives a plain answer and is written down without anything private', async () => {
    const { me, base } = await person();
    base.exec('DROP TABLE goals');
    expect(await me.refused('GET', '/goals')).toEqual([500, 'server_error']);
    expect(base.prepare('SELECT place FROM errors').all()).toHaveLength(1);
    // A flood of them does not fill the database
    for (let i = 0; i < 105; i++) await me.call('GET', '/goals');
    expect(base.prepare('SELECT place FROM errors').all()).toHaveLength(100);
  });
  it('a cleaning that fails is written down, and the run counts as failed', async () => {
    const { base, cron } = await person();
    base.exec('DROP TABLE attempts');
    await expect(cron('7 * * * *')).rejects.toThrow();
    expect(base.prepare("SELECT count(*) AS n FROM errors WHERE place = 'Cleaning'").get()).toEqual({ n: 1 });
  });
  it('gives the pages, leads to the right address and answers 404 for others', async () => {
    const { open } = server();
    expect(await (await open(`${SITE}/stats`)).text()).toBe('page /');
    expect(await (await open(`${SITE}/privacy`)).text()).toBe('page /privacy');
    const missing = await open(`${SITE}/nothing-here`);
    expect([missing.status, missing.headers.get('etag')]).toEqual([404, null]);
    expect((await open(`${SITE}/assets/old.js`)).status).toBe(404);
    const moved = await open('https://www.pulsora.uz/stats');
    expect([moved.status, moved.headers.get('location')]).toEqual([301, `${SITE}/stats`]);
  });
});

describe('accounts', () => {
  it('registering refuses what is wrong, and an email that is taken', async () => {
    const me = server().client();
    const send = (more: object) => me.refused('POST', '/auth/register', { name: 'Ali', email: 'a@example.com', key: key(), ...more });
    expect(await send({ name: '' })).toEqual([400, 'name_required', 'name']);
    expect(await send({ name: 'x'.repeat(500) })).toEqual([400, 'too_long', 'name']);
    expect(await send({ lastName: 'x'.repeat(500) })).toEqual([400, 'too_long', 'lastName']);
    expect((await send({ email: 'no' }))[0]).toBe(400);
    expect((await send({ key: 'short' }))[0]).toBe(400);
    expect((await send({}))[0]).toBe(201);
    expect(await send({ email: 'A@example.com ' })).toEqual([409, 'email_taken', 'email']);
  });
  it('a new account can only confirm its email', async () => {
    const { client, base } = server();
    const me = client();
    await me.call('POST', '/auth/register', { name: 'Ali', email: 'new@example.com', key: key() });
    expect(await me.refused('GET', '/transactions')).toEqual([403, 'unverified']);
    expect(await me.refused('POST', '/me/verify', { code: 'abc' })).toEqual([400, 'verify_code_shape', 'code']);
    expect((await me.call('POST', '/me/verify/send')).status).toBe(204);
    expect(await me.refused('POST', '/me/verify', { code: '000000' })).toEqual([400, 'wrong_verify_code', 'code']);
    expect((await me.call('POST', '/me/verify', { code: '123456' })).body.user.locked).toBe(0);
    expect((await me.call('GET', '/transactions')).status).toBe(200);
    // Already confirmed: both only say so.
    expect((await me.call('POST', '/me/verify/send')).status).toBe(204);
    expect((await me.call('POST', '/me/verify', { code: '1' })).status).toBe(200);
    // An old account on localhost stays unconfirmed, so the window can be tried again.
    base.exec('UPDATE users SET verified_at = 0, must_verify = 0');
    expect((await me.call('POST', '/me/verify', { code: '123456' })).body.user.verified).toBe(0);
    expect(await me.refused('POST', '/me/verify', { code: '111111' })).toEqual([400, 'wrong_verify_code', 'code']);
    expect(await me.refused('GET', '/copy')).toEqual([403, 'unverified']);
  });
  it('signing in counts the wrong tries and then waits', async () => {
    const { client } = await person();
    const other = client();
    const login = (email: string, seed: string) => other.refused('POST', '/auth/login', { email, key: key(seed) });
    expect(await login('nobody@example.com', 'a')).toEqual([401, 'wrong_credentials']);
    expect(await other.refused('POST', '/auth/login', { email: 'ali@example.com', key: 1 })).toEqual([401, 'wrong_credentials']);
    for (let i = 0; i < 9; i++) expect(await login('ali@example.com', 'b')).toEqual([401, 'wrong_credentials']);
    expect((await login('ali@example.com', 'a'))[0]).toBe(200);
    // The right password starts the count again.
    for (let i = 0; i < 10; i++) expect((await login('ali@example.com', 'b'))[0]).toBe(401);
    expect(await login('ali@example.com', 'a')).toEqual([429, 'too_many_attempts']);
  });
  it('an account that is being guessed from everywhere waits for a letter', async () => {
    const { client } = await person();
    const other = client();
    for (let i = 0; i < 101; i++) await other.call('POST', '/auth/login', { email: 'ali@example.com', key: key('b') }, { 'CF-Connecting-IP': `10.0.0.${i}` });
    const last = await other.call('POST', '/auth/login', { email: 'ali@example.com', key: key() }, { 'CF-Connecting-IP': '10.0.1.1' });
    expect([last.status, last.body.error]).toEqual([429, 'account_paused']);
  });
  it('a code gives a new password once, and ends every old session', async () => {
    const { client, me } = await person();
    const other = client();
    expect(await other.refused('POST', '/auth/recover/send', { email: 'no' })).toEqual([400, 'invalid_email', 'email']);
    for (const email of ['nobody@example.com', 'ali@example.com']) expect((await other.call('POST', '/auth/recover/send', { email })).status).toBe(204);
    const change = (more: object = {}) => other.refused('POST', '/auth/recover', { email: 'ali@example.com', code: '1234-5678', newKey: key('c'), ...more });
    expect(await change({ newKey: 'x' })).toEqual([400, 'invalid_request']);
    expect(await change({ code: '?' })).toEqual([400, 'wrong_recovery', 'code']);
    expect(await change({ code: '1234-5679' })).toEqual([400, 'wrong_recovery', 'code']);
    expect((await change())[0]).toBe(200);
    expect(await change()).toEqual([400, 'wrong_recovery', 'code']);
    expect(await me.refused('GET', '/wallets')).toEqual([401, 'signed_out']);
    expect((await other.call('GET', '/wallets')).status).toBe(200);
  });
  it('on the site the codes go by letter, only so many, and a silent mail service is told of', async () => {
    const letters: { to: string[]; subject: string }[] = [];
    let ok = true;
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { letters.push(JSON.parse(init.body as string)); return new Response('', { status: ok ? 200 : 500 }); });
    const { client } = server({ RESEND_KEY: 'test' });
    const me = client(SITE);
    await me.call('POST', '/auth/register', { name: 'Ali', email: 'new@example.com', key: key(), locale: 'ru' });
    expect((await me.call('POST', '/me/verify/send')).status).toBe(204);
    const code = letters.at(-1)!.subject.match(/\d{6}/)![0];
    expect(letters.at(-1)!.to).toEqual(['new@example.com']);
    expect((await me.call('POST', '/me/verify', { code })).body.user.verified).toBe(1);
    expect((await me.call('POST', '/auth/recover/send', { email: 'new@example.com' })).status).toBe(204);
    const recovery = letters.at(-1)!.subject.match(/[0-9A-Z]{4}-[0-9A-Z]{4}/)![0];
    expect((await me.call('POST', '/auth/recover', { email: 'new@example.com', code: recovery, newKey: key('d') })).status).toBe(200);
    for (let i = 0; i < 2; i++) await me.call('POST', '/auth/recover/send', { email: 'new@example.com' });
    expect(await me.refused('POST', '/auth/recover/send', { email: 'new@example.com' })).toEqual([429, 'too_many_attempts']);
    ok = false;
    const second = client(SITE);
    await second.call('POST', '/auth/register', { name: 'Vali', email: 'second@example.com', key: key() });
    for (let i = 0; i < 3; i++) expect(await second.refused('POST', '/me/verify/send')).toEqual([503, 'mail_unavailable']);
    expect(await second.refused('POST', '/me/verify/send')).toEqual([429, 'too_many_attempts']);
    for (let i = 0; i < 5; i++) expect((await second.refused('POST', '/me/verify', { code: '000000' }))[0]).toBe(400);
    expect(await second.refused('POST', '/me/verify', { code: '000000' })).toEqual([429, 'too_many_attempts']);
    // Without a key no letters can be sent at all.
    expect(await server().client(SITE).refused('POST', '/auth/recover/send', { email: 'a@example.com' })).toEqual([503, 'mail_unavailable']);
  });
  it('the profile takes only what is right', async () => {
    const { me } = await person();
    const patch = (body: object) => me.refused('PATCH', '/me', body);
    expect(await patch({ name: '' })).toEqual([400, 'name_required', 'name']);
    expect(await patch({ name: 5 })).toEqual([400, 'name_required', 'name']);
    expect(await patch({ lastName: 5 })).toEqual([400, 'invalid_request', 'lastName']);
    expect(await patch({ lastName: 'x'.repeat(500) })).toEqual([400, 'too_long', 'lastName']);
    expect(await patch({ currency: 'toString' })).toEqual([400, 'invalid_request', 'currency']);
    expect(await patch({ locale: 'fr' })).toEqual([400, 'invalid_request', 'locale']);
    expect((await me.call('PATCH', '/me', { name: ' Vali ', lastName: 'Karimov', locale: 'uz' })).body.user).toMatchObject({ name: 'Vali', lastName: 'Karimov', locale: 'uz' });
    expect((await me.call('GET', '/me/rates')).body.uzs.USD).toBe(12_000);
  });
  it('the password is asked for before what cannot be undone', async () => {
    const { me, client, record, base } = await person();
    const other = client();
    await other.call('POST', '/auth/login', { email: 'ali@example.com', key: key() });
    expect(await me.refused('POST', '/me/password', { newKey: 'x' })).toEqual([400, 'invalid_request']);
    expect(await me.refused('POST', '/me/password', { newKey: key('b'), key: 'x' })).toEqual([400, 'wrong_password', 'password']);
    expect(await me.refused('POST', '/me/password', { newKey: key('b'), key: key('c') })).toEqual([400, 'wrong_password', 'password']);
    expect((await me.call('POST', '/me/password', { newKey: key('b'), key: key() })).status).toBe(204);
    expect(await other.refused('GET', '/wallets')).toEqual([401, 'signed_out']);
    await me.call('POST', '/transactions', record());
    expect(await me.refused('DELETE', '/me/data', { key: key() })).toEqual([400, 'wrong_password', 'password']);
    expect((await me.call('DELETE', '/me/data', { key: key('b') })).status).toBe(204);
    expect((await me.call('GET', '/transactions')).body.items).toEqual([]);
    expect(await me.refused('DELETE', '/me', { key: key() })).toEqual([400, 'wrong_password', 'password']);
    expect((await me.call('DELETE', '/me', { key: key('b') })).status).toBe(204);
    for (const table of ['users', 'sessions', 'categories']) expect(base.prepare(`SELECT count(*) AS n FROM ${table}`).get()!.n).toBe(0);
  });
  it('lists the devices, signs one out, and keeps no more than five', async () => {
    const { me, client, base } = await person();
    // Used a while ago: sessions begun in one millisecond have no order.
    base.exec('UPDATE sessions SET seen_at = seen_at - 1000, created_at = created_at - 1000');
    const others = Array.from({ length: 5 }, () => client());
    for (const other of others) await other.call('POST', '/auth/login', { email: 'ali@example.com', key: key() }, { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/150.0 Safari/537.36' });
    // The first one gave its place away.
    expect(await me.refused('GET', '/me/devices')).toEqual([401, 'signed_out']);
    const { devices } = (await others[0]!.call('GET', '/me/devices')).body;
    expect(devices).toHaveLength(5);
    expect(devices[0].here).toBe(true);
    await others[0]!.call('DELETE', `/me/devices/${devices[0].id}`);
    await others[0]!.call('DELETE', `/me/devices/${devices[1].id}`);
    await others[0]!.call('DELETE', '/me/devices/unknown');
    expect((await others[0]!.call('GET', '/me/devices')).body.devices).toHaveLength(4);
    await others[0]!.call('POST', '/auth/logout');
    expect((await others[0]!.call('GET', '/session')).body.user).toBeNull();
    expect((await others[0]!.call('POST', '/auth/logout')).status).toBe(204);
  });
  it('a session goes on while it is used, and ends when it is over', async () => {
    const { me, base } = await person();
    base.exec(`UPDATE users SET seen_at = 0; UPDATE sessions SET seen_at = 0, expires_at = ${Date.now() + 86_400_000}`);
    expect((await me.call('GET', '/session')).headers.get('set-cookie')).toContain('Max-Age');
    expect(base.prepare('SELECT expires_at > ? AS longer, seen_at > 0 AS seen FROM sessions').get(Date.now() + 50 * 86_400_000)).toEqual({ longer: 1, seen: 1 });
    base.exec('UPDATE sessions SET expires_at = 1');
    expect(await me.refused('GET', '/wallets')).toEqual([401, 'signed_out']);
  });
  it('a photo is a small JPEG, seen only by its owner', async () => {
    const { me, client } = await person();
    const photo = Buffer.from([0xff, 0xd8, 0xff, 1]).toString('base64');
    for (const wrong of [undefined, '', '%', Buffer.from('GIF8').toString('base64')]) expect(await me.refused('PUT', '/me/photo', { photo: wrong })).toEqual([400, 'photo_unreadable']);
    const version = (await me.call('PUT', '/me/photo', { photo })).body.user.photo;
    expect((await me.call('GET', `/photos/${version}`)).headers.get('content-type')).toBe('image/jpeg');
    const other = client();
    await other.register('vali@example.com');
    expect(await other.refused('GET', `/photos/${version}`)).toEqual([404, 'not_found']);
    for (let i = 0; i < 29; i++) await me.call('PUT', '/me/photo', { photo });
    expect(await me.refused('PUT', '/me/photo', { photo })).toEqual([429, 'too_many_attempts']);
    expect((await me.call('DELETE', '/me/photo')).body.user.photo).toBe('');
  });
});

describe('records', () => {
  it('are added once, changed on top of what was seen, and deleted', async () => {
    const { me, record, income } = await person();
    const one = record({ rev: id() });
    expect((await me.call('POST', '/transactions', one)).status).toBe(201);
    await me.call('POST', '/transactions', one);
    expect((await me.call('GET', '/transactions')).body).toMatchObject({ total: { count: 1, amount: 1000 }, wallets: [{ id: 'cash', amount: 1000 }] });
    const next = { ...one, amount: 2500, type: 'income', categoryId: income, seen: one.rev, rev: id() };
    expect((await me.call('PUT', `/transactions/${one.id}`, next)).body.transaction).toMatchObject({ amount: 2500, type: 'income' });
    expect(await me.refused('PUT', `/transactions/${one.id}`, { ...next, rev: id() })).toEqual([409, 'record_changed']);
    expect((await me.wallet('cash')).balance).toBe(2500);
    expect((await me.call('DELETE', `/transactions/${one.id}`)).status).toBe(204);
    expect(await me.refused('DELETE', `/transactions/${one.id}`)).toEqual([404, 'not_found']);
    expect(await me.refused('PUT', `/transactions/${one.id}`, one)).toEqual([404, 'not_found']);
  });
  it('sent again after a lost answer, bring back neither an older sum nor what was deleted', async () => {
    const { me, record, card, base } = await person();
    await card('humo', 5000);
    const move = { from: 'cash', to: 'humo', amount: 5, received: null, currency: 'UZS', receivedCurrency: 'UZS', note: '', date: today };
    for (const [path, first] of [['/transactions', record({ rev: id() })], ['/transfers', { ...move, id: id(), rev: id() }]] as const) {
      const stored = async () => (await me.call('GET', '/transactions?transfers=1')).body.items.find((one: { id: string }) => one.id === first.id);
      expect((await me.call('POST', path, first)).status).toBe(201);
      // The same window, with the sum corrected before trying again
      expect((await me.call('POST', path, { ...first, amount: 40 })).status).toBeLessThan(300);
      expect((await stored()).amount).toBe(40);
      expect((await me.call('PUT', `${path}/${first.id}`, { ...first, amount: 70, seen: first.rev, rev: id() })).status).toBe(200);
      expect(await me.refused('POST', path, first)).toEqual([409, 'record_changed']);
      expect((await stored()).amount).toBe(70);
      expect((await me.call('DELETE', `${path}/${first.id}`)).status).toBe(204);
      expect(await me.refused('POST', path, first)).toEqual([404, 'not_found']);
      expect(await stored()).toBeUndefined();
    }
    const last = record({ rev: id() });
    await me.call('POST', '/transactions', last);
    expect((await me.call('DELETE', '/me/data', { key: key() })).status).toBe(204);
    expect(await me.refused('POST', '/transactions', last)).toEqual([404, 'not_found']);
    expect(Object.keys(base.prepare('SELECT * FROM deleted').get()!)).toEqual(['id', 'at']);
  });
  it('are refused with the reason', async () => {
    const { me, record, income } = await person();
    const post = (more: object) => me.refused('POST', '/transactions', record(more));
    expect(await post({ amount: 0 })).toEqual([400, 'amount_required', 'amount']);
    expect(await post({ date: '2999-01-01' })).toEqual([400, 'date_in_future', 'date']);
    expect(await post({ categoryId: income })).toEqual([400, 'invalid_category', 'category']);
    expect(await post({ wallet: 'visa' })).toEqual([400, 'wallet_not_found', 'wallet']);
    expect(await post({ currency: 'EUR' })).toEqual([409, 'currency_changed']);
    const kept = record();
    await me.call('POST', '/transactions', kept);
    expect(await me.refused('PUT', `/transactions/${kept.id}`, { ...kept, amount: -1 })).toEqual([400, 'amount_required', 'amount']);
    expect(await me.refused('PUT', `/transactions/${kept.id}`, { ...kept, categoryId: income })).toEqual([400, 'invalid_category', 'category']);
    expect(await me.refused('PUT', `/transactions/${kept.id}`, { ...kept, currency: 'EUR' })).toEqual([409, 'currency_changed']);
  });
  it('of another person cannot be seen, changed, taken over or deleted', async () => {
    const { me, client, record, expense } = await person();
    const mine = record();
    await me.call('POST', '/transactions', mine);
    const other = client();
    await other.register('vali@example.com');
    expect((await other.call('GET', '/transactions')).body.items).toEqual([]);
    expect(await other.refused('PUT', `/transactions/${mine.id}`, { ...mine, categoryId: null })).toEqual([404, 'not_found']);
    expect((await other.refused('POST', '/transactions', { ...mine, categoryId: null, amount: 9 }))[0]).toBe(400);
    expect(await other.refused('POST', '/transactions', record())).toEqual([400, 'invalid_category', 'category']);
    for (const path of [`/transactions/${mine.id}`, `/categories/${expense}`]) expect(await other.refused('DELETE', path)).toEqual([404, 'not_found']);
    expect((await me.call('GET', '/transactions')).body.items[0]).toMatchObject({ id: mine.id, amount: 1000 });
    // Nor does trying to delete it make its owner's own sending count as deleted
    expect((await me.call('POST', '/transactions', mine)).status).toBeLessThan(300);
  });
  it('are found by every filter, and come in pages without gaps', async () => {
    const { me, record, card, income, expense } = await person();
    await card('humo', 0);
    for (let i = 0; i < 5; i++) await me.call('POST', '/transactions', record({ note: `Хлеб ${i}`, date: `2026-01-0${i + 1}`, need: 'want' }));
    await me.call('POST', '/transactions', record({ type: 'income', categoryId: income, wallet: 'humo', note: 'Oylik' }));
    await me.call('POST', '/transactions', record({ categoryId: null, note: '' }));
    const count = async (query: string) => (await me.call('GET', `/transactions?${query}`)).body.total.count;
    expect(await Promise.all(['type=income', 'type=expense', 'from=2026-01-02&to=2026-01-04', 'category=none', `category=${expense}`, 'need=want', 'wallet=card', 'wallet=cash', `q=${encodeURIComponent('хлеб')}`].map(count))).toEqual([1, 6, 3, 1, 5, 5, 1, 6, 5]);
    for (const wrong of ['type=x', 'from=x', 'need=x', 'wallet=x', 'cursor=x']) expect((await me.refused('GET', `/transactions?${wrong}`))[0]).toBe(400);
    const seen: string[] = [];
    let cursor = '';
    do {
      const { body } = await me.call('GET', `/transactions?limit=3${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
      seen.push(...body.items.map((one: { id: string }) => one.id));
      cursor = body.nextCursor ?? '';
    } while (cursor);
    expect(new Set(seen).size).toBe(7);
    expect(seen).toHaveLength(7);
  });
  it('are added up for a month, a year and any days, and offered when they repeat', async () => {
    const { me, record, income } = await person();
    for (const amount of [100, 200, 300]) await me.call('POST', '/transactions', record({ amount: 500, note: 'Avtobus', need: amount === 100 ? 'must' : null }));
    await me.call('POST', '/transactions', record({ type: 'income', categoryId: income, amount: 9000 }));
    const month = today.slice(0, 7);
    for (const [view, period] of [['month', month], ['year', today.slice(0, 4)], ['range', `${today}_${today}`]]) {
      const { status, body } = await me.call('GET', `/summary?view=${view}&period=${period}&today=${today}`);
      expect([view, status]).toEqual([view, 200]);
      expect(body).toMatchObject({ allTime: { income: 9000, expense: 1500 }, current: { income: 9000, expense: 1500 }, since: today });
    }
    expect((await me.refused('GET', '/summary?view=week'))[0]).toBe(400);
    expect((await me.call('GET', `/frequent?today=${today}`)).body.frequent).toHaveLength(1);
    expect((await me.refused('GET', '/frequent'))[0]).toBe(400);
  });
  it('of debts are counted by the person they are with', async () => {
    const { me, record } = await person();
    const { categories } = (await me.call('GET', '/categories')).body;
    const debt = categories.find((one: { slug: string }) => one.slug === 'debtLent');
    await me.call('POST', '/transactions', record({ type: debt.type, categoryId: debt.id, person: 'Vali', due: '2027-01-01' }));
    expect((await me.call('GET', '/debts')).body.debts).toMatchObject([{ side: 'owed', person: 'Vali', left: 1000, due: '2027-01-01' }]);
  });
});

describe('cards and transfers', () => {
  it('a card is set by hand, and nothing is written over a newer sum', async () => {
    const { me, card } = await person();
    const put = (more: object, name = 'humo') => me.refused('PUT', `/wallets/${name}`, { balance: 5000, from: 0, currency: 'UZS', ...more });
    expect(await put({}, 'nothing')).toEqual([404, 'wallet_not_found']);
    expect(await put({ currency: 'EUR' })).toEqual([409, 'currency_changed']);
    expect(await put({ into: 'XXX' })).toEqual([400, 'invalid_request']);
    expect(await put({ into: 'USD' }, 'cash')).toEqual([400, 'invalid_request']);
    expect(await put({ balance: 1.5 })).toEqual([400, 'amount_required', 'amount']);
    expect(await put({ from: null })).toEqual([400, 'invalid_request']);
    expect(await put({ name: 'x'.repeat(500) })).toEqual([400, 'too_long', 'name']);
    expect(await put({ date: 'x' })).toEqual([400, 'invalid_date', 'date']);
    expect(await put({ date: '2999-01-01' })).toEqual([400, 'date_in_future', 'date']);
    expect(await put({ balance: Number.MAX_SAFE_INTEGER })).toEqual([400, 'amount_too_big', 'amount']);
    expect((await card('humo', 5000, { name: 'Oylik', date: '2026-01-02' })).status).toBe(204);
    expect(await put({ balance: 1 })).toEqual([409, 'balance_changed']);
    expect(await me.wallet('humo')).toMatchObject({ balance: 5000, name: 'Oylik', date: '2026-01-02' });
  });
  it('a card in dollars counts in dollars, also after the person changes the currency', async () => {
    const { me, card, record } = await person();
    await card('visa', 10_000, { into: 'USD' });
    expect(await me.wallet('visa')).toMatchObject({ own: 10_000, currency: 'USD', balance: 120_000_000 });
    const one = record({ wallet: 'visa', currency: 'USD', amount: 2500 });
    await me.call('POST', '/transactions', one);
    expect(await me.wallet('visa')).toMatchObject({ own: 7500 });
    expect((await me.call('PUT', `/transactions/${one.id}`, { ...one, amount: 1000 })).body.transaction).toMatchObject({ walletAmount: 1000 });
    expect((await me.call('PATCH', '/me', { currency: 'EUR' })).body.user.currency).toBe('EUR');
    expect(await me.wallet('visa')).toMatchObject({ own: 9000, currency: 'USD' });
    expect((await me.call('GET', '/transactions')).body.items[0].currency).toBe('EUR');
    await me.call('PATCH', '/me', { currency: 'UZS' });
    expect((await me.wallet('visa')).balance).toBe(108_000_000);
    // The card goes back to the currency of the person.
    expect((await me.call('PUT', '/wallets/visa', { balance: 100, from: 9000, currency: 'USD', into: 'UZS' })).status).toBe(204);
  });
  it('a card taken away leaves its records, and the cash as it was', async () => {
    const { me, card, record } = await person();
    await card('humo', 5000);
    await me.call('POST', '/transactions', record({ wallet: 'humo' }));
    expect((await me.call('DELETE', '/wallets/humo')).status).toBe(204);
    expect(await me.refused('DELETE', '/wallets/humo')).toEqual([404, 'wallet_not_found']);
    expect(await me.refused('DELETE', '/wallets/cash')).toEqual([404, 'wallet_not_found']);
    expect((await me.wallet('cash')).balance).toBe(0);
    expect((await me.call('GET', '/transactions')).body.items[0].wallet).toBe('cash');
  });
  it('a transfer moves money and is neither income nor an expense', async () => {
    const { me, card } = await person();
    await card('humo', 5000);
    await card('visa', 0, { into: 'USD' });
    const move = { id: id(), from: 'humo', to: 'cash', amount: 2000, currency: 'UZS', receivedCurrency: 'UZS', note: 'Naqd', date: today, rev: id() };
    const send = (more: object) => me.refused('POST', '/transfers', { ...move, id: id(), ...more });
    expect((await me.call('POST', '/transfers', move)).status).toBe(201);
    expect((await me.call('POST', '/transfers', move)).status).toBe(200);
    expect([(await me.wallet('humo')).balance, (await me.wallet('cash')).balance]).toEqual([3000, 2000]);
    expect((await me.call('GET', '/transactions?transfers=1')).body).toMatchObject({ items: [{ type: 'transfer', amount: 2000 }], total: { count: 0 } });
    expect((await me.call('GET', '/transactions?transfers=1&q=naqd')).body.items).toHaveLength(1);
    expect((await send({ to: 'humo' }))[0]).toBe(400);
    expect(await send({ to: 'uzcard' })).toEqual([400, 'wallet_not_found', 'to']);
    expect(await send({ currency: 'EUR' })).toEqual([409, 'currency_changed']);
    expect(await send({ to: 'visa', receivedCurrency: 'USD' })).toEqual([400, 'amount_required', 'received']);
    expect((await send({ to: 'visa', receivedCurrency: 'USD', received: 100 }))[0]).toBe(201);
    expect((await me.wallet('visa')).own).toBe(100);
    const put = (more: object) => me.refused('PUT', `/transfers/${move.id}`, { ...move, ...more });
    expect((await put({ amount: 1000, seen: move.rev, rev: id() }))[0]).toBe(200);
    expect(await put({ amount: 1, seen: id(), rev: id() })).toEqual([409, 'record_changed']);
    expect(await me.refused('PUT', `/transfers/${id()}`, move)).toEqual([404, 'not_found']);
    await me.call('DELETE', '/wallets/humo');
    expect(await put({})).toEqual([400, 'wallet_not_found']);
    expect((await me.call('DELETE', `/transfers/${move.id}`)).status).toBe(204);
    expect(await me.refused('DELETE', `/transfers/${move.id}`)).toEqual([404, 'not_found']);
  });
});

describe('categories, goals and repeats', () => {
  it('a category has one name, whatever the case, and may have a limit', async () => {
    const { me, expense } = await person();
    const look = { icon: 'dots', color: 'blue', need: 'want' };
    const post = (more: object) => me.call('POST', '/categories', { type: 'expense', name: 'Еда', ...look, ...more });
    expect((await post({ type: 'x' })).status).toBe(400);
    expect((await post({ name: ' ' })).body).toMatchObject({ error: 'category_name_required' });
    const made = (await post({ limit: 5000, forLimit: true })).body.category;
    expect(made).toMatchObject({ limit: 5000 });
    expect((await post({ name: 'еда', forLimit: true, limit: 1 })).body.error).toBe('category_exists');
    const put = (more: object, one = made.id) => me.refused('PUT', `/categories/${one}`, { name: 'Еда', ...look, ...more });
    expect(await put({ limit: 1, currency: 'EUR' })).toEqual([409, 'currency_changed']);
    expect(await put({ name: '' })).toEqual([400, 'category_name_required', 'name']);
    expect(await put({}, id())).toEqual([404, 'not_found']);
    expect((await put({ keepName: true, name: 'x' }, expense))[0]).toBe(204);
    expect(await put({ name: 'ЕДА' }, expense)).toEqual([409, 'category_exists', 'name']);
    // Without its limit it is not offered, and its name is free again.
    expect((await put({ limit: null }))[0]).toBe(204);
    expect((await post({ name: 'еда' })).body.category).toMatchObject({ id: made.id, name: 'еда', leftOver: false });
    expect((await me.call('DELETE', `/categories/${made.id}`)).status).toBe(204);
  });
  it('a limit in another currency is counted by the rates', async () => {
    const { me } = await person();
    const { id: one } = (await me.call('POST', '/categories', { type: 'expense', name: 'Kofe', icon: 'dots', color: 'blue', need: 'want', limit: 12_000_00 })).body.category;
    await me.call('PATCH', '/me', { currency: 'USD' });
    expect((await me.call('GET', '/categories')).body.categories.find((row: { id: string }) => row.id === one).limit).toBe(100);
  });
  it('a goal is written over only by who has seen it, and there are no more than 50', async () => {
    const { me } = await person();
    const goal = { name: 'Uy', icon: 'home', target: 1000, saved: 10, currency: 'USD', rev: id() };
    const one = id();
    const put = (more: object = {}, name = one) => me.refused('PUT', `/goals/${name}`, { ...goal, ...more });
    expect((await put())[0]).toBe(204);
    expect(await put({}, 'x')).toEqual([404, 'not_found']);
    expect(await put({ target: 0 })).toEqual([400, 'amount_required', 'target']);
    expect(await put({ currency: 'x' })).toEqual([400, 'invalid_request']);
    expect(await put({ seen: id(), rev: id() })).toEqual([409, 'record_changed']);
    expect(await put({ seen: id() }, id())).toEqual([404, 'not_found']);
    for (let i = 0; i < 49; i++) await put({}, id());
    expect(await put({}, id())).toEqual([400, 'too_many_goals']);
    expect((await me.call('GET', '/goals')).body.goals).toHaveLength(50);
    expect((await me.call('DELETE', `/goals/${one}`)).status).toBe(204);
    expect(await me.refused('DELETE', `/goals/${one}`)).toEqual([404, 'not_found']);
  });
  it('a repeat waits for its day and moves once', async () => {
    const { me, record, income } = await person();
    const one = id();
    const { date: _date, ...rest } = record();
    const repeat = { ...rest, next: '2027-01-31', every: 'month' };
    const put = (more: object = {}, name = one) => me.refused('PUT', `/repeats/${name}`, { ...repeat, ...more });
    expect(await put({}, 'x')).toEqual([404, 'not_found']);
    expect(await put({ next: 'x' })).toEqual([400, 'invalid_date', 'date']);
    expect(await put({ every: 'x' })).toEqual([400, 'invalid_request']);
    expect(await put({ day: 32 })).toEqual([400, 'invalid_request']);
    expect(await put({ categoryId: income })).toEqual([400, 'invalid_category', 'category']);
    expect((await put())[0]).toBe(204);
    expect(await me.refused('POST', `/repeats/${one}/next`, {})).toEqual([400, 'invalid_request']);
    expect(await me.refused('POST', `/repeats/${id()}/next`, { from: '2027-01-31' })).toEqual([404, 'not_found']);
    for (let i = 0; i < 2; i++) await me.call('POST', `/repeats/${one}/next`, { from: '2027-01-31' });
    expect((await me.call('GET', '/repeats')).body.repeats).toMatchObject([{ next: '2027-02-28', amount: 1000 }]);
    await me.call('PATCH', '/me', { currency: 'RUB' });
    expect((await me.call('GET', '/repeats')).body.repeats[0]).toMatchObject({ currency: 'RUB' });
    expect((await me.call('GET', '/copy')).body).toMatchObject({ user: { currency: 'RUB' }, records: [], repeats: [{ id: one }] });
    expect((await me.call('DELETE', `/repeats/${one}`)).status).toBe(204);
    expect(await me.refused('DELETE', `/repeats/${one}`)).toEqual([404, 'not_found']);
  });
});

describe('the admin panel', () => {
  it('does not exist for anybody else', async () => {
    const { me } = await person();
    expect(await me.refused('GET', '/admin')).toEqual([404, 'not_found']);
    expect(await me.refused('DELETE', '/admin/people/x', { key: key() })).toEqual([404, 'not_found']);
  });
  it('shows people without their records, finds, sorts and erases', async () => {
    const { me, base, client, record, userId } = await person();
    base.exec('UPDATE users SET admin = 1');
    await me.call('POST', '/transactions', record({ type: 'income', categoryId: null, amount: 12_000_00 }));
    const other = await client().register('oktam@example.com', { name: 'Öktam' });
    const list = async (query = '') => (await me.call('GET', `/admin?${query}`)).body.list.map((one: { name: string }) => one.name);
    const report = (await me.call('GET', '/admin')).body;
    expect(report).toMatchObject({ people: { total: 2 }, records: { total: 1, today: 1 }, found: 2, first: 0 });
    expect(report.list.find((one: { id: string }) => one.id === userId)).toMatchObject({ balance: 100, currency: 'USD', email: 'ali@example.com' });
    expect(JSON.stringify(report)).not.toMatch(/hash|salt|Non/);
    expect(await list("q=o'ktam")).toEqual(['Öktam']);
    expect(await list('sort=balance&up=1')).toEqual(['Öktam', 'Ali']);
    expect(await list('sort=joined&page=2')).toEqual([]);
    expect(await list('status=unverified')).toEqual([]);
    expect(await list('visit=idle&status=verified')).toEqual([]);
    for (const wrong of ['offset=x', 'offset=900', 'page=0', 'size=7', 'sort=email', 'visit=x']) expect(await me.refused('GET', `/admin?${wrong}`)).toEqual([400, 'invalid_request']);
    expect(await me.refused('DELETE', `/admin/people/${other}`, {})).toEqual([400, 'wrong_password', 'password']);
    expect((await me.call('DELETE', `/admin/people/${other}`, { key: key() })).status).toBe(204);
    expect(await me.refused('DELETE', `/admin/people/${userId}`, { key: key() })).toEqual([404, 'person_not_found']);
    base.exec('UPDATE rates SET data = \'{"uzs":{},"date":""}\'');
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
    expect((await me.call('GET', '/admin')).body).toMatchObject({ ratesDate: null, list: [{ currency: 'UZS', balance: 12_000_00 }] });
    // Without rates nothing can be counted in another currency.
    expect(await me.refused('PATCH', '/me', { currency: 'USD' })).toEqual([503, 'rates_unavailable', 'currency']);
    expect(await me.refused('GET', '/me/rates')).toEqual([503, 'rates_unavailable']);
    expect(await me.refused('PUT', '/wallets/visa', { balance: 1, from: 0, currency: 'UZS', into: 'USD' })).toEqual([503, 'rates_unavailable']);
  });
  it('the timer deletes what is over', async () => {
    const { base, cron } = await person();
    base.exec('UPDATE sessions SET expires_at = 1');
    await cron('7 * * * *');
    expect(base.prepare('SELECT count(*) AS n FROM sessions').get()!.n).toBe(0);
    await cron('*/5 * * * *');
    expect(base.prepare('SELECT count(*) AS n FROM users').get()!.n).toBe(1);
  });
});

describe('signing in with Google', () => {
  const KEYS = { GOOGLE_ID: 'our-client', GOOGLE_SECRET: 'our-secret' };
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  /** Goes to Google and comes back as the person it names. `more` changes what Google says, `back` the address of the return. */
  async function visit(app: ReturnType<typeof server>, said: object, { back = {}, status = 200, cookies = true }: { back?: Record<string, string>; status?: number; cookies?: boolean } = {}) {
    const start = await app.open(`${SITE}/api/auth/google?locale=ru`);
    const asked = new URL(start.headers.get('location')!).searchParams;
    const cookie = start.headers.get('set-cookie')!.split(';')[0]!;
    const sent: URLSearchParams[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: { body: URLSearchParams }) => {
      sent.push(init.body);
      const claims = { iss: 'https://accounts.google.com', aud: 'our-client', nonce: asked.get('nonce'), exp: Date.now() / 1000 + 60, email_verified: true, given_name: 'Ali', family_name: 'Valiyev', ...said };
      return Response.json(status === 200 ? { id_token: `x.${part(claims)}.x` } : { error: 'invalid_client' }, { status });
    });
    const query = new URLSearchParams({ code: 'a-code', state: asked.get('state')!, ...back });
    const answer = await app.open(`${SITE}/api/auth/google/back?${query}`, cookies ? { headers: { Cookie: cookie } } : {});
    const session = answer.headers.getSetCookie().find((one) => one.startsWith('__Host-pulsora='))?.split(';')[0];
    const user = session ? ((await (await app.open(`${SITE}/api/session`, { headers: { Cookie: session } })).json()) as { user: Record<string, unknown> }).user : null;
    return { to: answer.headers.get('location'), user, session, asked, sent };
  }
  const gmail = { sub: '1', email: 'Ali@gmail.com' };

  it('is offered only when the server has its keys', async () => {
    expect((await server().client().call('GET', '/session')).body.google).toBeUndefined();
    expect((await server().open(`${SITE}/api/auth/google`)).headers.get('location')).toBe('/login?google=google_failed');
    expect((await server(KEYS).client().call('GET', '/session')).body).toEqual({ user: null, google: true });
  });
  it('opens an account with its categories, and finds it the next time even under another email', async () => {
    const app = server(KEYS);
    const { to, user, asked, sent } = await visit(app, gmail);
    expect([to, user]).toEqual(['/', expect.objectContaining({ email: 'ali@gmail.com', name: 'Ali', lastName: 'Valiyev', locale: 'ru', verified: 1, locked: 0, noPassword: 1 })]);
    expect([asked.get('redirect_uri'), asked.get('code_challenge_method'), sent[0]!.get('redirect_uri')]).toEqual([`${SITE}/api/auth/google/back`, 'S256', `${SITE}/api/auth/google/back`]);
    expect(asked.toString()).not.toContain('our-secret');
    expect(app.base.prepare('SELECT count(*) AS n FROM categories').get()!.n).toBeGreaterThan(5);
    expect((await visit(app, { ...gmail, email: 'new@gmail.com' })).user!.id).toBe(user!.id);
    // No password opens it
    expect(await app.client().refused('POST', '/auth/login', { email: 'ali@gmail.com', key: key() })).toEqual([401, 'wrong_credentials']);
  });
  it('joins a confirmed account and leaves its password', async () => {
    const app = server(KEYS);
    const id = await app.client().register('ali@gmail.com');
    expect((await visit(app, gmail)).user).toMatchObject({ id, noPassword: 0 });
    expect((await app.client().call('POST', '/auth/login', { email: 'ali@gmail.com', key: key() })).status).toBe(200);
  });
  it('takes an account nobody confirmed away from whoever made it', async () => {
    const app = server(KEYS);
    const stranger = app.client();
    await stranger.call('POST', '/auth/register', { name: 'Eve', email: 'ali@gmail.com', key: key() });
    expect((await visit(app, gmail)).user).toMatchObject({ verified: 1, locked: 0, noPassword: 1 });
    expect((await stranger.call('GET', '/session')).body.user).toBeNull();
    expect((await stranger.call('POST', '/auth/login', { email: 'ali@gmail.com', key: key() })).status).toBe(401);
  });
  it('an email Google cannot answer for opens no account that exists, and a new one waits for its code', async () => {
    const app = server(KEYS);
    await app.client().register('ali@example.com');
    expect(await visit(app, { sub: '2', email: 'ali@example.com' })).toMatchObject({ to: '/login?google=google_password', user: null });
    expect((await visit(app, { sub: '3', email: 'vali@example.com' })).user).toMatchObject({ verified: 0, locked: 1 });
    expect((await visit(app, { sub: '4', email: 'office@example.com', hd: 'example.com' })).user).toMatchObject({ verified: 1, locked: 0 });
  });
  it('a code from a letter lets go of a Google account tied before the email was confirmed', async () => {
    const app = server(KEYS);
    await visit(app, { sub: '3', email: 'vali@example.com' });
    const owner = app.client();
    await owner.call('POST', '/auth/recover/send', { email: 'vali@example.com' });
    expect((await owner.call('POST', '/auth/recover', { email: 'vali@example.com', code: '12345678', newKey: key('b') })).status).toBe(200);
    expect((await visit(app, { sub: '3', email: 'vali@example.com' })).user).toBeNull();
  });
  it('refuses an answer that is not for this browser, this app or this moment', async () => {
    const failed = { to: '/login?google=google_failed', user: null };
    const app = server(KEYS);
    for (const how of [{ back: { state: 'other' } }, { back: { code: '' } }, { cookies: false }] as { back?: Record<string, string>; cookies?: boolean }[]) expect(await visit(app, gmail, how)).toMatchObject({ ...failed, sent: [] });
    for (const said of [{ aud: 'other' }, { iss: 'https://evil.example' }, { nonce: 'other' }, { exp: 1 }, { email_verified: false }, { sub: '' }, { email: 'no' }]) expect(await visit(app, { ...gmail, ...said }), JSON.stringify(said)).toMatchObject(failed);
    expect(app.base.prepare('SELECT count(*) AS n FROM users').get()!.n).toBe(0);
    expect(await visit(app, gmail, { back: { error: 'access_denied' } })).toMatchObject({ to: '/', user: null });
    // A wrong secret is something the admin has to hear of
    expect(await visit(app, gmail, { status: 401 })).toMatchObject(failed);
    expect(app.base.prepare('SELECT place FROM errors').all()).toEqual([{ place: 'Google' }]);
  });
  it('looks a person up by an index, and leads back to the sign-in when the database fails', async () => {
    const app = server(KEYS);
    const query = readFileSync('worker/google.ts', 'utf8').match(/"(SELECT id FROM users WHERE google_id[^"]*)"/)![1]!;
    expect(app.base.prepare(`EXPLAIN QUERY PLAN ${query}`).get('1')!.detail).toContain('users_google');
    app.base.exec('DROP TABLE attempts');
    expect(await visit(app, gmail)).toMatchObject({ to: '/login?google=google_failed', user: null });
    expect(app.base.prepare('SELECT place FROM errors').all()).toEqual([{ place: 'Google' }]);
  });
  it('whoever has no password may still clear and delete what is their own', async () => {
    const app = server(KEYS);
    const { session } = await visit(app, gmail);
    const erase = (path: string) => app.open(`${SITE}/api${path}`, { method: 'DELETE', headers: { Origin: SITE, 'Content-Type': 'application/json', Cookie: session! }, body: '{}' });
    expect((await erase('/me/data')).status).toBe(204);
    expect((await erase('/me')).status).toBe(204);
    expect(app.base.prepare('SELECT count(*) AS n FROM users').get()!.n).toBe(0);
  });
});
