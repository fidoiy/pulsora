import { Hono } from 'hono';
import { conversionFactor } from '../shared/money';
import { newRecoveryCode, readRecoveryCode } from '../shared/recovery';
import type { AdminReport } from '../shared/types';
import { checkEmail, normalizeEmail, PEOPLE_PAGE } from '../shared/validation';
import { confirmPassword } from './account';
import type { AppEnv } from './env';
import { fail, readBody } from './http';
import { readRates } from './rates';
import { hashRecovery } from './security';

/** Every balance is shown in one currency, so people can be compared. */
const SHOWN = 'USD';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The state of the whole service for its owner. Of people it tells only the name, the photo, the balance, whether the email is confirmed and the times of joining and last activity: no emails and no single records. */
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
  const first = (page - 1) * PEOPLE_PAGE;
  const offset = minutes * 60_000;
  const now = Date.now();
  const midnight = Math.floor((now + offset) / DAY) * DAY - offset;
  const db = c.env.DB;

  const read = async () => {
    const began = Date.now();
    const results = await db.batch<Record<string, number>>([
      db.prepare(
        `SELECT count(*) AS total, COALESCE(sum(seen_at > ?1), 0) AS day, COALESCE(sum(seen_at > ?2), 0) AS week, COALESCE(sum(seen_at > ?3), 0) AS month, COALESCE(sum(created_at > ?2), 0) AS newWeek FROM users`,
      ).bind(now - DAY, now - 7 * DAY, now - 30 * DAY),
      db.prepare('SELECT count(*) AS total FROM transactions'),
      db.prepare('SELECT count(*) AS total FROM transactions WHERE created_at >= ?').bind(midnight),
      db.prepare('SELECT currency, count(*) AS n FROM users GROUP BY currency ORDER BY n DESC, currency'),
      db.prepare('SELECT count(*) AS total FROM sessions WHERE expires_at > ?').bind(now),
      db.prepare('SELECT count(*) AS total FROM attempts WHERE blocked = 1 AND reset_at > ?').bind(now),
      db.prepare('SELECT COALESCE(sum(at > ?1), 0) AS day, count(*) AS week FROM errors WHERE at > ?2').bind(now - DAY, now - 7 * DAY),
      db.prepare('SELECT id, at, place, message FROM errors ORDER BY at DESC, id DESC LIMIT 10'),
      db.prepare(
        `SELECT id, name, last_name AS lastName, COALESCE((SELECT version FROM photos WHERE user_id = users.id), '') AS photo, verified_at > 0 AS verified, currency, created_at AS joinedAt, seen_at AS seenAt,
           (SELECT total(CASE type WHEN 'income' THEN amount ELSE -amount END) FROM transactions WHERE user_id = users.id)
             + (SELECT total(CASE WHEN to_wallet IS NOT NULL THEN to_amount END) - total(CASE WHEN from_wallet IS NOT NULL THEN from_amount END) FROM transfers WHERE user_id = users.id)
             + (SELECT total(amount) FROM wallets WHERE user_id = users.id) AS balance
         FROM users ORDER BY seen_at DESC, created_at DESC, id LIMIT ? OFFSET ?`,
      ).bind(PEOPLE_PAGE, first),
    ]);
    return { results, ms: Date.now() - began };
  };
  const [{ results, ms }, rates] = await Promise.all([read(), readRates(db)]);
  const [users, records, recordsToday, currencies, sessions, blocked, errors, latest, list] = results.map((result) => result.results);

  const { total, newWeek, ...active } = users![0]! as { total: number; newWeek: number; day: number; week: number; month: number };
  const report: AdminReport = {
    people: { total, newWeek, active },
    first,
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

/**
 * Lets a person who forgot their password in again: a code that works once within a day, for them to set a new password with.
 * The person tells their email, which has to be the one of the chosen account, because names repeat and the panel shows no emails. The password itself is never seen here.
 */
admin.post('/people/:id/recovery', async (c) => {
  const body = await readBody(c);
  const email = normalizeEmail(body.email);
  const wrong = checkEmail(email);
  if (wrong) return fail(c, 400, wrong, 'email');
  const denied = await confirmPassword(c, body.key);
  if (denied) return denied;
  const code = newRecoveryCode();
  const { meta } = await c.env.DB.prepare('UPDATE users SET recovery_hash = ?, recovery_until = ? WHERE id = ? AND email = ? AND admin = 0')
    .bind(await hashRecovery(readRecoveryCode(code)!), Date.now() + DAY, c.req.param('id'), email).run();
  return meta.changes ? c.json({ code }) : fail(c, 404, 'other_email', 'email');
});

/** Erases a person with everything they keep. The admin gives their own password again, and cannot be erased from here. */
admin.delete('/people/:id', async (c) => {
  const denied = await confirmPassword(c, (await readBody(c)).key);
  if (denied) return denied;
  const { meta } = await c.env.DB.prepare('DELETE FROM users WHERE id = ? AND admin = 0').bind(c.req.param('id')).run();
  return meta.changes ? c.body(null, 204) : fail(c, 404, 'person_not_found');
});
