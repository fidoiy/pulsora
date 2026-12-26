import { Hono } from 'hono';
import { periodOf, periodRange, shiftPeriod } from '../shared/dates';
import { limitsOf, newsOfLimits } from '../shared/limits';
import { isLocale } from '../shared/locales';
import { NEWS } from '../shared/news';
import type { Category, Summary } from '../shared/types';
import { en } from '../src/i18n/en';
import { monthWords } from '../src/i18n/intl';
import { ru } from '../src/i18n/ru';
import { uz } from '../src/i18n/uz';
import { listCategories } from './categories';
import type { AppEnv } from './env';
import { fail, readBody } from './http';
import { readRates } from './rates';
import { report } from './report';
import { allowAttempt } from './security';
import { encrypt, isPushAddress, publicKey, sign } from './webpush';

const WORDS = { en, ru, uz };
const HOUR = 60 * 60_000;
/** Between these hours of the device the evening is spoken of, and news may come. */
const EVENING = [18, 22] as const, DAYTIME = [10, 21] as const;
/** When the admin may hear of failures */
const AWAKE = [8, 23] as const;
/** So many devices at a time, every five minutes: the free plan allows 50 questions to the database in one go, a device takes up to five and finding them up to six. */
const AT_ONCE = 8;
const MAX_DEVICES = 10;

export const push = new Hono<AppEnv>();

interface Device { endpoint: string; p256dh: string; auth: string }
interface Note { title: string; body: string; tag: string; url: string }

/** Sends one notification. A device that is gone is forgotten. Gives the answer of the service, or 0 without one. */
async function send(env: AppEnv['Bindings'], device: Device, note: Note, seconds: number): Promise<number> {
  try {
    const answer = await fetch(device.endpoint, {
      method: 'POST',
      headers: { Authorization: await sign(env.VAPID_KEY!, new URL(device.endpoint).origin), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(seconds), Urgency: 'normal' },
      body: await encrypt(JSON.stringify(note), device),
      signal: AbortSignal.timeout(10_000),
    });
    await answer.body?.cancel();
    if (answer.status === 404 || answer.status === 410) await env.DB.prepare('DELETE FROM pushes WHERE endpoint = ?').bind(device.endpoint).run();
    else if (!answer.ok) console.error(`Push service: ${answer.status}`);
    return answer.status;
  } catch (error) {
    console.error('Push service:', error);
    return 0;
  }
}

const isTaken = (status: number) => status >= 200 && status < 300;

const wordsOf = (locale: string) => WORDS[isLocale(locale) ? locale : 'en'];

const isZone = (value: unknown): value is string => {
  if (typeof value !== 'string' || !value || value.length > 60) return false;
  try { return Boolean(new Intl.DateTimeFormat('en', { timeZone: value })); } catch { return false; }
};
const isKeyOf = (value: unknown, bytes: number): value is string => typeof value === 'string' && /^[\w-]+$/.test(value) && value.length === Math.ceil(bytes * 4 / 3);

/** Without a key (a copy of the app that nobody set up) there are no notifications. */
push.get('/key', (c) => c.json({ key: c.env.VAPID_KEY ? publicKey(c.env.VAPID_KEY) : null }));

/** Signs a device up, or keeps it signed up: the app says so each time it opens. `hello` asks for a first notification, to see that they come. */
push.put('/', async (c) => {
  const { endpoint, p256dh, auth, zone, hello } = await readBody(c);
  if (!isPushAddress(endpoint) || !isKeyOf(p256dh, 65) || !isKeyOf(auth, 16) || !isZone(zone)) return fail(c, 400, 'invalid_request');
  const { user, tokenHash } = c.var;
  const db = c.env.DB;
  await db.batch([
    db.prepare('DELETE FROM pushes WHERE endpoint = ? AND user_id <> ?').bind(endpoint, user.id),
    db.prepare(
      `INSERT INTO pushes (endpoint, user_id, session, p256dh, auth, zone, news, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET session = excluded.session, p256dh = excluded.p256dh, auth = excluded.auth, zone = excluded.zone`,
    ).bind(endpoint, user.id, tokenHash, p256dh, auth, zone, NEWS, Date.now()),
    db.prepare('DELETE FROM pushes WHERE user_id = ?1 AND endpoint NOT IN (SELECT endpoint FROM pushes WHERE user_id = ?1 ORDER BY created_at DESC LIMIT ?2)').bind(user.id, MAX_DEVICES),
  ]);
  if (hello === true && c.env.VAPID_KEY && (await allowAttempt(db, `push:${user.id}`, 10, HOUR))) {
    const words = wordsOf(user.locale);
    c.executionCtx.waitUntil(send(c.env, { endpoint, p256dh, auth }, { title: words.push.hello, body: words.push.helloText, tag: 'hello', url: '/settings' }, 600));
  }
  return c.body(null, 204);
});

push.delete('/', async (c) => {
  const { endpoint } = await readBody(c);
  await c.env.DB.prepare('DELETE FROM pushes WHERE endpoint = ? AND user_id = ?').bind(typeof endpoint === 'string' ? endpoint : '', c.var.user.id).run();
  return c.body(null, 204);
});

/** The day and the hour in a time zone */
function clockOf(zone: string, now: number): { day: string; hour: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' }).formatToParts(now).map(({ type, value }) => [type, value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

const nameOf = (category: Category, words: typeof en) => category.name || (category.slug && (words.categories as Record<string, string>)[category.slug]) || words.common.uncategorized;

type Row = Device & { userId: string; currency: string; locale: string; day: string; told: string };

/** Tells a device of the limits that have come close or are over since the last time. */
async function tellLimits(env: AppEnv['Bindings'], row: Row) {
  const db = env.DB;
  // Taken before anything is sent: whatever goes wrong, nobody hears the same twice in an evening.
  const { meta } = await db.prepare('UPDATE pushes SET checked = ?1 WHERE endpoint = ?2 AND checked <> ?1').bind(row.day, row.endpoint).run();
  if (!meta.changes) return;
  const month = row.day.slice(0, 7);
  const { from, to } = periodRange('month', month);
  const categories = (await listCategories(db, { id: row.userId, currency: row.currency })).filter(({ limit }) => limit);
  if (!categories.length) return;
  const { results } = await db.prepare(
    "SELECT category_id AS categoryId, type, SUM(amount) AS amount FROM transactions WHERE user_id = ? AND currency = ? AND type = 'expense' AND date BETWEEN ? AND ? GROUP BY category_id",
  ).bind(row.userId, row.currency, from, to).all<Summary['categories'][number]>();
  const news = newsOfLimits(limitsOf(categories, { categories: results }), month, row.told);
  if (!news) return;
  const words = wordsOf(row.locale);
  const line = ({ category, share }: (typeof news.limits)[number]) => words.push.limit.replace(/\{(name|percent)\}/g, (_, part) => (part === 'name' ? nameOf(category, words) : `${Math.round(share * 100)}%`));
  const [first, ...others] = news.limits;
  // The fullest is the title, the others stand under it.
  const status = await send(env, row, { title: line(first!), body: others.slice(0, 3).map(line).join('\n'), tag: 'limits', url: '/plans' }, 4 * 60 * 60);
  if (isTaken(status)) await db.prepare('UPDATE pushes SET told = ? WHERE endpoint = ?').bind(news.told, row.endpoint).run();
  return status;
}

async function tellNews(env: AppEnv['Bindings'], row: Row) {
  const { meta } = await env.DB.prepare('UPDATE pushes SET news = ?1 WHERE endpoint = ?2 AND news < ?1').bind(NEWS, row.endpoint).run();
  const words = wordsOf(row.locale).push;
  if (meta.changes) return send(env, row, { title: words.newsTitle, body: words.news, tag: 'news', url: '/' }, 3 * 24 * 60 * 60);
}

/** Offers what the month that has just ended came to. No sums: a locked phone shows this to everyone. */
async function tellMonth(env: AppEnv['Bindings'], row: Row) {
  const month = shiftPeriod('month', periodOf('month', row.day), -1);
  const { meta } = await env.DB.prepare('UPDATE pushes SET month = ?1 WHERE endpoint = ?2 AND month < ?1').bind(month, row.endpoint).run();
  if (!meta.changes) return;
  const { from, to } = periodRange('month', month);
  const any = await env.DB.prepare('SELECT 1 FROM transactions WHERE user_id = ? AND currency = ? AND date BETWEEN ? AND ? LIMIT 1').bind(row.userId, row.currency, from, to).first();
  if (!any) return;
  const words = wordsOf(row.locale);
  return send(env, row, { title: words.month.title.replace('{month}', monthWords(isLocale(row.locale) ? row.locale : 'en', month).of), body: words.push.month, tag: 'month', url: `/?month=${month}` }, 24 * 60 * 60);
}

/** Every five minutes (`triggers` in wrangler.jsonc): whoever has their evening hears of their limits, during the first day of a month of the one before, and during any day of news. */
export async function tellDevices(env: AppEnv['Bindings'], now: number) {
  if (!env.VAPID_KEY) return;
  const { results: zones } = await env.DB.prepare('SELECT DISTINCT zone FROM pushes').all<{ zone: string }>();
  const clocks = zones.map(({ zone }) => ({ zone, ...clockOf(zone, now) }));
  const jobs: (() => Promise<number | void>)[] = [];
  /** Finds the devices whose clock is right and who have not heard yet, as long as there is room for them in this run. */
  const tell = async (clocks: { zone: string; day: string; hour: number }[], [from, to]: readonly [number, number], which: string, how: typeof tellLimits) => {
    const places = clocks.filter(({ hour }) => hour >= from && hour < to);
    if (!places.length || jobs.length >= AT_ONCE) return;
    const { results } = await env.DB.prepare(
      `SELECT endpoint, p256dh, auth, users.id AS userId, currency, locale, told, place.value ->> 'day' AS day
       FROM pushes JOIN json_each(?1) AS place ON place.value ->> 'zone' = pushes.zone JOIN users ON users.id = pushes.user_id
       JOIN sessions ON token_hash = session AND expires_at > ?2 WHERE ${which} LIMIT ?3`,
    ).bind(JSON.stringify(places), now, AT_ONCE - jobs.length).all<Row>();
    jobs.push(...results.map((row) => () => how(env, row)));
  };
  await tell(clocks, EVENING, "checked <> place.value ->> 'day'", tellLimits);
  // Old rates are asked for once here, not by every device for itself.
  if (jobs.length) await readRates(env.DB);
  // The month before the day of the device, as "2026-11"
  await tell(clocks.filter(({ day }) => day.endsWith('-01')), DAYTIME, "month < strftime('%Y-%m', place.value ->> 'day', '-1 day')", tellMonth);
  if (NEWS) await tell(clocks, DAYTIME, `news < ${NEWS}`, tellNews);
  // One that fails must not stop the others.
  const failed: unknown[] = [];
  for (const done of await Promise.allSettled(jobs.map((job) => job()))) {
    if (done.status === 'rejected') failed.push(done.reason);
    // A device that is gone is no failure.
    else if (done.value !== undefined && !isTaken(done.value) && ![404, 410].includes(done.value)) failed.push(`The service answered ${done.value || 'nothing'}`);
  }
  // Once for all of them: one run may ask the database only so much.
  if (failed.length) await report(env.DB, 'Notifications', failed[0]);
}

/** Once an hour, by day: the devices of the admin hear that something went wrong since the last time. What it was stands in the admin panel. */
export async function tellAdmin(env: AppEnv['Bindings'], now: number) {
  if (!env.VAPID_KEY) return;
  const db = env.DB;
  const { count } = (await db.prepare('SELECT count(*) AS count FROM errors WHERE told = 0 AND at > ?').bind(now - 24 * HOUR).first<{ count: number }>())!;
  if (!count) return;
  const { results } = await db.prepare(
    'SELECT endpoint, p256dh, auth, zone, locale FROM pushes JOIN users ON users.id = pushes.user_id AND admin = 1 JOIN sessions ON token_hash = session AND expires_at > ?',
  ).bind(now).all<Device & { zone: string; locale: string }>();
  const awake = results.filter(({ zone }) => { const { hour } = clockOf(zone, now); return hour >= AWAKE[0] && hour < AWAKE[1]; });
  if (!awake.length) return;
  await db.prepare('UPDATE errors SET told = 1 WHERE told = 0').run();
  await Promise.all(awake.map((device) => {
    const words = wordsOf(device.locale).push;
    return send(env, device, { title: words.failed, body: words.failedText.replace('{count}', String(count)), tag: 'failed', url: '/admin' }, 12 * 60 * 60);
  }));
}
