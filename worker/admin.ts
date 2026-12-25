import { Hono } from 'hono';
import { conversionFactor, CURRENCIES } from '../shared/money';
import type { AdminReport } from '../shared/types';
import { PEOPLE_PAGE, PEOPLE_SIZES } from '../shared/validation';
import { confirmPassword } from './account';
import type { AppEnv } from './env';
import { fail, readBody } from './http';
import { readRates } from './rates';

/** Every balance is shown in one currency, so people can be compared. */
const SHOWN = 'USD';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** What the filters above the table let through. The words come from the address, the conditions only from here; `week` is the time 7 days ago. */
const FILTERS: Record<string, Record<string, (week: number) => string>> = {
  visit: { active: (week) => `seen_at > ${week}`, idle: (week) => `COALESCE(NULLIF(seen_at, 0), created_at) < ${week}` },
  status: { verified: () => 'verified_at > 0', unverified: () => 'verified_at <= 0' },
};
/** Balances are compared in one currency: ?6 is what a unit of each is worth. */
const SORTS: Record<string, string> = {
  seen: 'seen_at', joined: 'created_at', balance: 'balance * COALESCE((SELECT value FROM json_each(?6) WHERE key = users.currency), 1)',
};

/** Without the case, the marks over letters and apostrophes, so "oktam" finds "Öktam" and "O'ktam". SQLite lowers only Latin letters. */
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f'’‘ʻʼ`]/g, '').toLowerCase();

/** The ids of everyone whose name or email has these words in it. */
async function findPeople(db: D1Database, search: string) {
  const words = plain(search).split(/\s+/).filter(Boolean);
  const { results } = await db.prepare('SELECT id, name, last_name AS lastName, email FROM users').all<{ id: string; name: string; lastName: string; email: string }>();
  return results.filter((one) => {
    const text = plain(`${one.name} ${one.lastName} ${one.email}`);
    return words.every((word) => text.includes(word));
  }).map(({ id }) => id);
}

/** The state of the whole service for its owner. Of people it tells only the name, the email, the photo, the balance, whether the email is confirmed, on how many devices they used the app in the last 7 days and the times of joining and last activity: no single records. */
export const admin = new Hono<AppEnv>();

admin.use(async (c, next) => {
  // For everyone else this address does not exist.
  if (!c.var.user.admin) return fail(c, 404, 'not_found');
  await next();
});

// `total` instead of `sum`, because `sum` fails when it grows past 64 bits: one person's records must not close the panel.
admin.get('/', async (c) => {
  // Minutes ahead of UTC, so "today" begins where the reader is.
  const minutes = Number(c.req.query('offset') ?? 0);
  if (!Number.isInteger(minutes) || Math.abs(minutes) > 840) return fail(c, 400, 'invalid_request');
  const page = Number(c.req.query('page') ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 1e6) return fail(c, 400, 'invalid_request');
  const size = Number(c.req.query('size') ?? PEOPLE_PAGE);
  const sort = c.req.query('sort') ?? 'seen';
  const chosen = Object.keys(FILTERS).flatMap((name) => { const value = c.req.query(name); return value ? [{ name, value }] : []; });
  if (!PEOPLE_SIZES.includes(size) || !Object.hasOwn(SORTS, sort) || chosen.some(({ name, value }) => !Object.hasOwn(FILTERS[name]!, value))) return fail(c, 400, 'invalid_request');
  const way = c.req.query('up') ? 'ASC' : 'DESC';
  const first = (page - 1) * size;
  const offset = minutes * 60_000;
  const now = Date.now();
  const midnight = Math.floor((now + offset) / DAY) * DAY - offset;
  const db = c.env.DB;
  const search = (c.req.query('q') ?? '').trim().slice(0, 100);
  const ids = search ? JSON.stringify(await findPeople(db, search)) : null;
  const conditions = chosen.map(({ name, value }) => ` AND ${FILTERS[name]![value]!(now - 7 * DAY)}`).join('');
  const matching = `FROM users WHERE (?1 IS NULL OR id IN (SELECT value FROM json_each(?1)))${conditions}`;
  const rates = await readRates(db);
  const worth = JSON.stringify(rates ? Object.fromEntries(Object.keys(CURRENCIES).filter((code) => rates.uzs[code]).map((code) => [code, conversionFactor(rates.uzs, code, SHOWN)])) : {});

  const read = async () => {
    const began = Date.now();
    const results = await db.batch<Record<string, number>>([
      db.prepare(
        `SELECT count(*) AS total, COALESCE(sum(seen_at > ?1), 0) AS day, COALESCE(sum(seen_at > ?2), 0) AS week, COALESCE(sum(seen_at > ?3), 0) AS month, COALESCE(sum(created_at > ?2), 0) AS newWeek FROM users`,
      ).bind(now - DAY, now - 7 * DAY, now - 30 * DAY),
      db.prepare('SELECT count(*) AS total FROM transactions'),
      db.prepare('SELECT count(*) AS total FROM transactions WHERE created_at >= ?').bind(midnight),
      db.prepare('SELECT currency, count(*) AS n FROM users GROUP BY currency ORDER BY n DESC, currency'),
      db.prepare('SELECT count(*) AS total FROM sessions WHERE expires_at > ? AND seen_at > ?').bind(now, now - 7 * DAY),
      db.prepare('SELECT count(*) AS total FROM attempts WHERE blocked = 1 AND reset_at > ?').bind(now),
      db.prepare('SELECT COALESCE(sum(at > ?1), 0) AS day, count(*) AS week FROM errors WHERE at > ?2').bind(now - DAY, now - 7 * DAY),
      db.prepare('SELECT id, at, place, message FROM errors ORDER BY at DESC, id DESC LIMIT 10'),
      db.prepare(
        `SELECT id, name, last_name AS lastName, email, COALESCE((SELECT version FROM photos WHERE user_id = users.id), '') AS photo, verified_at > 0 AS verified, currency, created_at AS joinedAt, seen_at AS seenAt,
           (SELECT count(*) FROM sessions WHERE user_id = users.id AND expires_at > ?2 AND sessions.seen_at > ?3) AS devices,
           (SELECT total(CASE type WHEN 'income' THEN amount ELSE -amount END) FROM transactions WHERE user_id = users.id)
             + (SELECT total(CASE WHEN to_wallet IS NOT NULL THEN to_amount END) - total(CASE WHEN from_wallet IS NOT NULL THEN from_amount END) FROM transfers WHERE user_id = users.id)
             + (SELECT total(amount) FROM wallets WHERE user_id = users.id) AS balance
         ${matching} ORDER BY ${SORTS[sort]} ${way}, seen_at DESC, created_at DESC, id LIMIT ?4 OFFSET ?5`,
      ).bind(ids, now, now - 7 * DAY, size, first, ...(sort === 'balance' ? [worth] : [])),
      db.prepare(`SELECT count(*) AS total ${matching}`).bind(ids),
    ]);
    return { results, ms: Date.now() - began };
  };
  const { results, ms } = await read();
  const [users, records, recordsToday, currencies, sessions, blocked, errors, latest, list, found] = results.map((result) => result.results);

  const { total, newWeek, ...active } = users![0]! as { total: number; newWeek: number; day: number; week: number; month: number };
  const report: AdminReport = {
    people: { total, newWeek, active },
    first,
    found: found![0]!.total!,
    list: (list as unknown as AdminReport['list']).map((person) =>
      rates ? { ...person, currency: SHOWN, balance: Math.round(person.balance * conversionFactor(rates.uzs, person.currency, SHOWN)) } : person),
    records: { total: records![0]!.total!, today: recordsToday![0]!.total! },
    currencies: (currencies as unknown as { currency: string; n: number }[]).map(({ currency, n }) => ({ currency, people: n })),
    sessions: sessions![0]!.total!,
    blocked: blocked![0]!.total!,
    database: { bytes: results[0]!.meta.size_after, ms },
    ratesDate: rates?.date ?? null,
    errors: { day: errors![0]!.day!, week: errors![0]!.week!, latest: latest as unknown as AdminReport['errors']['latest'] },
  };
  return c.json(report);
});

/** Erases a person with everything they keep. The admin gives their own password again, and cannot be erased from here. */
admin.delete('/people/:id', async (c) => {
  const denied = await confirmPassword(c, (await readBody(c)).key);
  if (denied) return denied;
  const { meta } = await c.env.DB.prepare('DELETE FROM users WHERE id = ? AND admin = 0').bind(c.req.param('id')).run();
  return meta.changes ? c.body(null, 204) : fail(c, 404, 'person_not_found');
});
