import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { limitsOf, newsOfLimits } from '../shared/limits';
import { CURRENCIES } from '../shared/money';
import { NEWS } from '../shared/news';
import type { Category } from '../shared/types';
import { encrypt, fromBase64, isPushAddress, publicKey, sign, toBase64 } from '../worker/webpush';

// The real encryption, with an ear at the door: what is sealed cannot be read again.
vi.mock('../worker/webpush', async (original) => {
  const real = await original<typeof import('../worker/webpush')>();
  return { ...real, encrypt: vi.fn(real.encrypt) };
});

const phone = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };

/** The worker on an empty database with every migration. `asked` counts what the database was asked; `broken` is a value on which it fails. */
async function service() {
  // The types of the worker are checked apart from those of the tests (tsconfig.worker.json), so its file has no types here.
  type Tell = (env: object, now: number) => Promise<void>;
  const { tellDevices, tellAdmin } = (await import('../worker/push' as string)) as { tellDevices: Tell; tellAdmin: Tell };
  const folder = join(import.meta.dirname, '../migrations');
  const base = new DatabaseSync(':memory:');
  for (const file of readdirSync(folder).sort()) base.exec(readFileSync(join(folder, file), 'utf8'));
  const state = { asked: 0, broken: '' };
  const DB = {
    prepare: (sql: string) => {
      const bound = (...values: (string | number)[]) => {
        const ask = <T>(answer: () => T) => { state.asked++; if (state.broken && values.includes(state.broken)) throw new Error('The database does not answer'); return answer(); };
        return {
          bind: bound,
          all: async () => ask(() => ({ results: base.prepare(sql).all(...values) })),
          first: async () => ask(() => base.prepare(sql).get(...values) ?? null),
          run: async () => ask(() => ({ meta: { changes: Number(base.prepare(sql).run(...values).changes) } })),
        };
      };
      return bound();
    },
  };
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const env = { DB, VAPID_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)) };
  /** Somebody with one expense on `date` and a phone in Tashkent that has heard all the news */
  const add = (id: string, date: string) => {
    base.prepare("INSERT INTO users (id, email, name, salt, password_hash, created_at) VALUES (?1, ?1, ?1, '', '', 0)").run(id);
    base.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?1, ?1, 0, 9e15)').run(id);
    base.prepare("INSERT INTO transactions (id, user_id, type, amount, currency, date, created_at, updated_at) VALUES (?1, ?1, 'expense', 5, 'UZS', ?2, 0, 0)").run(id, date);
    base.prepare("INSERT INTO pushes (endpoint, user_id, session, p256dh, auth, zone, news, created_at) VALUES (?1, ?2, ?2, ?3, ?4, 'Asia/Tashkent', ?5, 0)").run(`https://fcm.googleapis.com/${id}`, id, phone.p256dh, phone.auth, NEWS);
  };
  return { base, state, DB, add, tell: (time: string) => tellDevices(env, Date.parse(`${time}:00+05:00`)), alarm: (time: string) => tellAdmin(env, Date.parse(`${time}:00+05:00`)) };
}

describe('notifications', () => {
  it('are encrypted as in the example of the standard (RFC 8291, appendix A)', async () => {
    const publicPart = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
    const raw = fromBase64(publicPart);
    const [x, y] = [toBase64(raw.slice(1, 33)), toBase64(raw.slice(33))];
    const curve = { name: 'ECDH', namedCurve: 'P-256' };
    const keys = {
      publicKey: await crypto.subtle.importKey('raw', raw, curve, true, []),
      privateKey: await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, curve, true, ['deriveBits']),
    };
    const sealed = await encrypt('When I grow up, I want to be a watermelon', {
      p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    }, { keys, salt: fromBase64('DGv6ra1nlYgDCS1FRnbzlw') });
    expect(toBase64(sealed)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  });

  it('are signed, for one service only', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const secret = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));
    const [, head, body, signature, key] = (await sign(secret, 'https://fcm.googleapis.com', 1_000_000_000)).match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/)!;
    expect(key).toBe(publicKey(secret));
    expect(JSON.parse(atob(body!))).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_000_000 + 43_200, sub: 'https://pulsora.uz' });
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, fromBase64(signature!), new TextEncoder().encode(`${head}.${body}`))).toBe(true);
  });

  it('go only to the services of browsers', () => {
    for (const good of ['https://fcm.googleapis.com/fcm/send/a:b', 'https://web.push.apple.com/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=1']) expect(isPushAddress(good), good).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://localhost/x', 'https://evilpush.apple.com/', 'https://a@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', '', null]) expect(isPushAddress(bad), String(bad)).toBe(false);
  });

  it('tell of a limit once when it is close and once when it is over', () => {
    const category = { id: 'food', limit: 100 } as Category;
    const limits = (amount: number) => limitsOf([category, { id: 'fun', limit: null } as Category], { categories: [{ categoryId: 'food', type: 'expense', amount }] });
    expect(newsOfLimits(limits(79), '2026-12', '')).toBeNull();
    const close = newsOfLimits(limits(80), '2026-12', '')!;
    expect(close.limits).toHaveLength(1);
    expect(newsOfLimits(limits(100), '2026-12', close.told)).toBeNull();
    const over = newsOfLimits(limits(101), '2026-12', close.told)!;
    expect(newsOfLimits(limits(150), '2026-12', over.told)).toBeNull();
    expect(newsOfLimits(limits(90), '2026-12', over.told)).toBeNull();
    expect(newsOfLimits(limits(90), '2027-01', over.told)).not.toBeNull();
  });

  it('offer the summary of a month once, on the first day of the next one, to whoever wrote something down', async () => {
    const { base, add, tell } = await service();
    add('writes', '2026-11-30');
    add('older', '2026-10-31');
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { sent.push(url.split('/').pop()!); return new Response(null, { status: 201 }); });
    try {
      const at = async (time: string) => { sent.length = 0; await tell(time); return [...sent]; };
      expect(await at('2026-11-30T12:00')).toEqual([]);
      expect(await at('2026-12-01T09:55')).toEqual([]);
      expect(await at('2026-12-01T10:00')).toEqual(['writes']);
      expect(await at('2026-12-01T10:05')).toEqual([]);
      expect(await at('2026-12-02T12:00')).toEqual([]);
      expect(base.prepare('SELECT DISTINCT month FROM pushes').all()).toEqual([{ month: '2026-11' }]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('tell only the admin that something failed, once, and not at night', async () => {
    const { base, add, alarm } = await service();
    add('owner', '2026-12-05');
    add('other', '2026-12-05');
    base.exec("UPDATE users SET admin = 1 WHERE id = 'owner'");
    const fail = (time: string) => base.prepare("INSERT INTO errors (at, place, message) VALUES (?, 'Mail', 'x')").run(Date.parse(`${time}:00+05:00`));
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { sent.push(url.split('/').pop()!); return new Response(null, { status: 201 }); });
    try {
      const at = async (time: string) => { sent.length = 0; await alarm(time); return [...sent]; };
      expect(await at('2026-12-07T12:07')).toEqual([]);
      fail('2026-12-08T02:00');
      expect(await at('2026-12-08T02:07')).toEqual([]);
      expect(await at('2026-12-08T08:07')).toEqual(['owner']);
      expect(await at('2026-12-08T09:07')).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('that no service takes are written down once for the whole run', async () => {
    const { base, add, tell } = await service();
    for (const id of ['a', 'b']) add(id, '2026-11-30');
    vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }));
    const silence = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await tell('2026-12-01T10:00');
      expect(base.prepare('SELECT place, message FROM errors').all()).toEqual([{ place: 'Notifications', message: 'The service answered 403' }]);
    } finally {
      silence.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('tell news once, by day, only to a device that has not heard them', async () => {
    const { base, add, tell } = await service();
    add('heard', '2026-12-05');
    add('waits', '2026-12-05');
    base.prepare("UPDATE pushes SET news = ? WHERE user_id = 'waits'").run(NEWS - 1);
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { if (url.startsWith('https://fcm.')) sent.push(url.split('/').pop()!); return new Response(null, { status: 201 }); });
    const silence = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const at = async (time: string) => { sent.length = 0; await tell(time); return [...sent]; };
      expect(await at('2026-12-07T09:55')).toEqual([]);
      expect(await at('2026-12-07T21:00')).toEqual([]);
      expect(await at('2026-12-08T10:00')).toEqual(['waits']);
      expect(await at('2026-12-08T10:05')).toEqual([]);
    } finally {
      silence.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('name a limit as it was typed, stay within the free plan, and go on when one device fails', async () => {
    const { base, state, add, tell } = await service();
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { asked.push(new URL(url).host); return new Response(null, { status: 201 }); });
    const silence = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (let i = 0; i < 12; i++) {
        add(`p${i}`, '2026-12-05');
        // In another currency, so the rates are asked for too
        base.prepare("INSERT INTO categories (id, user_id, type, name, icon, color, position, created_at, need, limit_amount, limit_currency) VALUES (?1, ?1, 'expense', '$& {percent} $1', 'car', 'blue', 0, 0, 'want', 1, 'USD')").run(`p${i}`);
        base.prepare('UPDATE transactions SET category_id = id, amount = 20000 WHERE id = ?').run(`p${i}`);
      }
      // Old ones: the source is asked again, once for everybody
      const rates = Object.fromEntries(Object.keys(CURRENCIES).map((code) => [code, code === 'UZS' ? 1 : 12000]));
      base.prepare('INSERT INTO rates (id, data, fetched_at) VALUES (1, ?, 0)').run(JSON.stringify({ date: '2026-12-07', uzs: rates }));
      state.broken = 'https://fcm.googleapis.com/p0';
      vi.mocked(encrypt).mockClear();
      await tell('2026-12-07T18:00');
      expect(state.asked).toBeLessThanOrEqual(50);
      expect(asked.filter((host) => host === 'cbu.uz')).toHaveLength(1);
      const first = vi.mocked(encrypt).mock.calls.length;
      expect(first).toBeGreaterThan(3);
      await tell('2026-12-07T18:05');
      await tell('2026-12-07T18:10');
      const titles = vi.mocked(encrypt).mock.calls.map(([note]) => (JSON.parse(note) as { title: string }).title);
      expect(titles).toHaveLength(11);
      expect(new Set(titles)).toEqual(new Set(['$& {percent} $1: 167% of limit']));
    } finally {
      silence.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

it('a category made for a limit stays in the form while the limit is there, also without exchange rates', async () => {
  const { listCategories } = (await import('../worker/categories' as string)) as { listCategories: (db: object, user: { id: string; currency: string }) => Promise<Category[]> };
  const { base, DB, add } = await service();
  add('ali', '2026-12-05');
  base.prepare("INSERT INTO categories (id, user_id, type, name, icon, color, position, created_at, need, limit_amount, limit_currency, for_limit) VALUES ('taxi', 'ali', 'expense', 'Taxi', 'car', 'blue', 0, 0, 'want', 100, 'USD', 1)").run();
  vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }));
  const silence = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    expect(await listCategories(DB, { id: 'ali', currency: 'UZS' })).toMatchObject([{ limit: null, leftOver: false }]);
    base.prepare("UPDATE categories SET limit_amount = NULL, limit_currency = NULL").run();
    expect(await listCategories(DB, { id: 'ali', currency: 'UZS' })).toMatchObject([{ limit: null, leftOver: true }]);
  } finally {
    silence.mockRestore();
    vi.unstubAllGlobals();
  }
});
