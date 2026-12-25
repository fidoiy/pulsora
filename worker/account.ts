import { Hono, type Context } from 'hono';
import type { Device } from '../shared/devices';
import { DEFAULT_CATEGORIES } from '../shared/categories';
import { conversionFactor, CURRENCIES, DEFAULT_CURRENCY, MAX_AMOUNT } from '../shared/money';
import { newRecoveryCode, readRecoveryCode, WORKSHOP_RECOVERY } from '../shared/recovery';
import type { User } from '../shared/types';
import { isLocale } from '../shared/locales';
import { modernUzbek } from '../shared/uzbek';
import { checkEmail, checkLastName, checkName, normalizeEmail } from '../shared/validation';
import type { AppEnv } from './env';
import { fail, readBody, requireUser } from './http';
import { mailCode } from './mail';
import { readRates } from './rates';
import {
  allowAttempt, clearAttempts, clearCookie, clientNetwork, hashKey, hashRecovery, hashVerify, isKey, randomHex, readSession, sameHash, sha256,
  startSession, USER_COLUMNS,
} from './security';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const account = new Hono<AppEnv>();

const isUnique = (error: unknown) => String(error).includes('UNIQUE constraint failed');

account.post('/auth/register', async (c) => {
  const body = await readBody(c);
  const email = normalizeEmail(body.email);
  const typed = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const given = { name: typed(body.name), lastName: typed(body.lastName) };
  // Checked before the letters change too: a very long text must not keep the server busy.
  const tooLong = checkLastName(given.name) ? 'name' : checkLastName(given.lastName) ? 'lastName' : null;
  if (tooLong) return fail(c, 400, 'too_long', tooLong);
  const { name, lastName } = modernUzbek(given);
  const nameError = checkName(name);
  if (nameError) return fail(c, 400, nameError, 'name');
  const lastNameError = checkLastName(lastName);
  if (lastNameError) return fail(c, 400, lastNameError, 'lastName');
  const emailError = checkEmail(email);
  if (emailError) return fail(c, 400, emailError, 'email');
  if (!isKey(body.key)) return fail(c, 400, 'invalid_request');
  if (!(await allowAttempt(c.env.DB, `register:${clientNetwork(c)}`, Number(c.env.REGISTER_LIMIT), 60 * MINUTE))) {
    return fail(c, 429, 'too_many_attempts');
  }

  const id = crypto.randomUUID();
  const salt = randomHex(16);
  const now = Date.now();
  const defaults = DEFAULT_CATEGORIES.map((category, position) => ({ ...category, position, id: crypto.randomUUID() }));
  let user: User;
  try {
    // One batch is one transaction: an account never exists without its categories.
    const done = await c.env.DB.batch<User>([
      c.env.DB.prepare(
        'INSERT INTO users (id, email, name, last_name, salt, password_hash, currency, locale, created_at, must_verify) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)',
      ).bind(id, email, name, lastName, salt, await hashKey(salt, body.key), DEFAULT_CURRENCY, isLocale(body.locale) ? body.locale : 'en', now),
      c.env.DB.prepare(
        `INSERT INTO categories (id, user_id, type, slug, icon, color, position, created_at, need)
         SELECT value ->> 'id', ?1, value ->> 'type', value ->> 'slug', value ->> 'icon', value ->> 'color', value ->> 'position', ?2, value ->> 'need'
         FROM json_each(?3)`,
      ).bind(id, now, JSON.stringify(defaults)),
      c.env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).bind(id),
    ]);
    user = done[2]!.results[0]!;
  } catch (error) {
    if (isUnique(error)) return fail(c, 409, 'email_taken', 'email');
    throw error;
  }
  await startSession(c, id);
  return c.json({ user }, 201);
});

/** Wrong passwords for one account in a day, from everywhere together. After them only a code from a letter opens it: the owner is never locked out, whoever is guessing. */
const WRONG_A_DAY = 100;
const guessesOf = async (email: string) => `account:${await sha256(email)}`;

account.post('/auth/login', async (c) => {
  const body = await readBody(c);
  const email = normalizeEmail(body.email);
  if (checkEmail(email) || !isKey(body.key)) return fail(c, 401, 'wrong_credentials');
  const db = c.env.DB;
  const ip = clientNetwork(c);
  const [accountKey, guesses] = [`login:${await sha256(`${ip}|${email}`)}`, await guessesOf(email)];
  // Looked up while the attempts are counted; without a free attempt it is not used.
  const found = db
    .prepare(`SELECT ${USER_COLUMNS}, salt, password_hash FROM users WHERE email = ?`)
    .bind(email)
    .first<User & { salt: string; password_hash: string }>();
  found.catch(() => {});
  if (!(await allowAttempt(db, accountKey, 10, 15 * MINUTE)) || !(await allowAttempt(db, `login:${ip}`, 200, 15 * MINUTE))) {
    return fail(c, 429, 'too_many_attempts');
  }
  // The same answer for an address without an account
  if (!(await allowAttempt(db, guesses, WRONG_A_DAY, DAY))) return fail(c, 429, 'account_paused');
  const row = await found;
  // Hash even for an unknown address, so the answer takes the same time.
  const hash = await hashKey(row?.salt ?? 'none', body.key);
  if (!row || !sameHash(hash, row.password_hash)) return fail(c, 401, 'wrong_credentials');
  await Promise.all([clearAttempts(db, accountKey), clearAttempts(db, guesses), startSession(c, row.id)]);
  const { salt: _salt, password_hash: _hash, ...user } = row;
  return c.json({ user });
});

/** How long a code for a new password works */
const RECOVERY = 60 * MINUTE;

/**
 * Sends a code for a new password to the email of the account, and nowhere else: whoever only knows the email gets nothing.
 * The answer is the same whether there is such an account or not, and does not wait for the letter.
 */
account.post('/auth/recover/send', async (c) => {
  const body = await readBody(c);
  const email = normalizeEmail(body.email);
  if (checkEmail(email)) return fail(c, 400, 'invalid_email', 'email');
  const db = c.env.DB;
  const local = isWorkshop(c);
  if (!local) {
    if (!(await allowAttempt(db, `recover-letters:${clientNetwork(c, 48)}`, Number(c.env.LETTER_LIMIT) / 2, DAY)) || !(await allowAttempt(db, `recover-send:${await sha256(email)}`, 3, 60 * MINUTE))) {
      return fail(c, 429, 'too_many_attempts');
    }
    const spent = await db.prepare("SELECT 1 FROM attempts WHERE key = 'recover-letters' AND count >= ? AND reset_at > ?").bind(LETTERS.recover, Date.now()).first();
    if (spent || !c.env.RESEND_KEY) return fail(c, 503, 'mail_unavailable');
  }
  c.executionCtx.waitUntil((async () => {
    const user = await db.prepare('SELECT id, locale FROM users WHERE email = ?').bind(email).first<{ id: string; locale: string }>();
    if (!user || (!local && !(await allowAttempt(db, 'recover-letters', LETTERS.recover, DAY)))) return;
    const code = local ? WORKSHOP_RECOVERY : newRecoveryCode();
    await db.prepare('UPDATE users SET recovery_hash = ?, recovery_until = ? WHERE id = ?').bind(await hashRecovery(readRecoveryCode(code)!), Date.now() + RECOVERY, user.id).run();
    if (!local) await mailCode(c.env, email, code, user.locale, 'recovery');
  })());
  return c.body(null, 204);
});

/** A new password for a code from the letter. It works once. Whoever has it reads that mailbox, so the email is confirmed too. */
account.post('/auth/recover', async (c) => {
  const body = await readBody(c);
  const email = normalizeEmail(body.email);
  if (!isKey(body.newKey)) return fail(c, 400, 'invalid_request');
  const code = readRecoveryCode(body.code);
  if (checkEmail(email) || !code) return fail(c, 400, 'wrong_recovery', 'code');
  const db = c.env.DB;
  const ip = clientNetwork(c);
  const accountKey = `recover:${await sha256(`${ip}|${email}`)}`;
  if (!(await allowAttempt(db, accountKey, 10, 15 * MINUTE)) || !(await allowAttempt(db, `login:${ip}`, 200, 15 * MINUTE))) {
    return fail(c, 429, 'too_many_attempts');
  }
  const salt = randomHex(16);
  // One statement checks and takes away the code, so it can never be used twice.
  const user = await db
    .prepare(
      `UPDATE users SET salt = ?1, password_hash = ?2, recovery_hash = '', recovery_until = 0, verified_at = CASE verified_at WHEN 0 THEN ?6 ELSE verified_at END
       WHERE email = ?3 AND recovery_hash = ?4 AND recovery_until > ?5
       RETURNING ${USER_COLUMNS}`,
    )
    .bind(salt, await hashKey(salt, body.newKey), email, await hashRecovery(code), Date.now(), Date.now())
    .first<User>();
  if (!user) return fail(c, 400, 'wrong_recovery', 'code');
  // Whoever knew the old password is signed out everywhere.
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
  await Promise.all([accountKey, await guessesOf(email), `login:${await sha256(`${ip}|${email}`)}`].map((key) => clearAttempts(db, key)));
  await startSession(c, user.id);
  return c.json({ user });
});

account.post('/auth/logout', async (c) => {
  const session = await readSession(c);
  if (session) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(session.tokenHash).run();
  clearCookie(c);
  return c.body(null, 204);
});

/** Tells the app who is signed in. "Nobody" is a normal answer here, not an error. */
account.get('/session', async (c) => {
  const user = (await readSession(c))?.user;
  if (!user) return c.json({ user: null });
  // Names saved before the new Uzbek alphabet change when their owner opens the app.
  const modern = modernUzbek(user);
  if (modern.name !== user.name || modern.lastName !== user.lastName) {
    await c.env.DB.prepare('UPDATE users SET name = ?, last_name = ? WHERE id = ? AND name = ? AND last_name = ?')
      .bind(modern.name, modern.lastName, user.id, user.name, user.lastName).run();
  }
  return c.json({ user: modern });
});

account.use('/me/*', requireUser);
account.use('/me', requireUser);

account.get('/me/rates', async (c) => {
  const rates = await readRates(c.env.DB);
  return rates ? c.json(rates) : fail(c, 503, 'rates_unavailable');
});

account.patch('/me', async (c) => {
  const body = await readBody(c);
  const { user } = c.var;
  // Only what was sent is written: another device may be changing something else at the same moment.
  const change: Partial<Record<'name' | 'lastName' | 'currency' | 'locale', string>> = {};
  if (body.name !== undefined) {
    change.name = typeof body.name === 'string' ? body.name.trim() : '';
    const error = checkName(change.name);
    if (error) return fail(c, 400, error, 'name');
  }
  if (body.lastName !== undefined) {
    if (typeof body.lastName !== 'string') return fail(c, 400, 'invalid_request', 'lastName');
    change.lastName = body.lastName.trim();
    const error = checkLastName(change.lastName);
    if (error) return fail(c, 400, error, 'lastName');
  }
  if (change.name !== undefined || change.lastName !== undefined) {
    // An Uzbek name typed in the old letters is kept in the new ones.
    const modern = modernUzbek({ name: change.name ?? user.name, lastName: change.lastName ?? user.lastName });
    if (change.name !== undefined || modern.name !== user.name) change.name = modern.name;
    if (change.lastName !== undefined || modern.lastName !== user.lastName) change.lastName = modern.lastName;
    // New letters can be longer: "ё" becomes "yo".
    for (const field of ['name', 'lastName'] as const) if (checkLastName(modern[field])) return fail(c, 400, 'too_long', field);
  }
  if (body.currency !== undefined) {
    if (typeof body.currency !== 'string' || !Object.hasOwn(CURRENCIES, body.currency)) return fail(c, 400, 'invalid_request', 'currency');
    if (body.currency !== user.currency) change.currency = body.currency;
  }
  if (body.locale !== undefined) {
    if (!isLocale(body.locale)) return fail(c, 400, 'invalid_request', 'locale');
    change.locale = body.locale;
  }
  const changes = [
    c.env.DB.prepare(
      `UPDATE users SET name = COALESCE(?1, name), last_name = COALESCE(?2, last_name), currency = COALESCE(?3, currency), locale = COALESCE(?4, locale)
       WHERE id = ?5 RETURNING ${USER_COLUMNS}`,
    ).bind(change.name ?? null, change.lastName ?? null, change.currency ?? null, change.locale ?? null, user.id),
  ];
  if (change.currency) {
    const currency = change.currency;
    const rates = await readRates(c.env.DB);
    if (!rates) return fail(c, 503, 'rates_unavailable', 'currency');
    const factors = JSON.stringify(Object.fromEntries(Object.keys(CURRENCIES).map((from) => [from, conversionFactor(rates.uzs, from, currency)])));
    const tooBig = await c.env.DB.prepare(
      `SELECT 1 FROM transactions, json_each(?1) AS factor
       WHERE user_id = ?2 AND origin_currency = factor.key AND origin_amount * factor.value > ?3
       UNION ALL
       SELECT 1 FROM wallets, json_each(?1) AS factor
       WHERE user_id = ?2 AND origin_currency = factor.key AND ABS(origin_amount) * factor.value > ?3
       UNION ALL
       SELECT 1 FROM transfers, json_each(?1) AS factor
       WHERE user_id = ?2 AND ((from_origin_currency = factor.key AND from_origin_amount * factor.value > ?3) OR (to_origin_currency = factor.key AND to_origin_amount * factor.value > ?3)) LIMIT 1`,
    ).bind(factors, user.id, MAX_AMOUNT).first();
    if (tooBig) return fail(c, 400, 'conversion_too_big', 'currency');
    // Always from what was typed, so rounding never adds up and the way back is exact.
    changes.push(
      c.env.DB.prepare(
        `UPDATE transactions SET currency = ?3, amount = CASE WHEN origin_currency = ?3 THEN origin_amount
           ELSE MAX(1, CAST(ROUND(origin_amount * factor.value) AS INTEGER)) END
         FROM json_each(?1) AS factor WHERE user_id = ?2 AND origin_currency = factor.key`,
      ).bind(factors, user.id, currency),
      c.env.DB.prepare(
        `UPDATE wallets SET amount = CASE WHEN origin_currency = ?3 THEN origin_amount ELSE CAST(ROUND(origin_amount * factor.value) AS INTEGER) END
         FROM json_each(?1) AS factor WHERE user_id = ?2 AND origin_currency = factor.key`,
      ).bind(factors, user.id, currency),
      c.env.DB.prepare(
        `UPDATE transfers SET currency = ?3, ${['from', 'to'].map((end) => `${end}_amount = CASE WHEN ${end}_origin_currency = ?3 THEN ${end}_origin_amount
           ELSE MAX(1, CAST(ROUND(${end}_origin_amount * (SELECT value FROM json_each(?1) WHERE key = ${end}_origin_currency)) AS INTEGER)) END`).join(', ')}
         WHERE user_id = ?2`,
      ).bind(factors, user.id, currency),
    );
  }
  const [saved] = await c.env.DB.batch<User>(changes);
  return c.json({ user: saved!.results[0] });
});

/** Asks for the password again before anything irreversible. */
export async function confirmPassword(c: Context<AppEnv>, key: unknown) {
  const { id } = c.var.user;
  if (!isKey(key)) return fail(c, 400, 'wrong_password', 'password');
  if (!(await allowAttempt(c.env.DB, `confirm:${id}`, 10, 15 * MINUTE))) return fail(c, 429, 'too_many_attempts');
  const row = await c.env.DB.prepare('SELECT salt, password_hash FROM users WHERE id = ?')
    .bind(id)
    .first<{ salt: string; password_hash: string }>();
  if (!row || !sameHash(await hashKey(row.salt, key), row.password_hash)) return fail(c, 400, 'wrong_password', 'password');
  await clearAttempts(c.env.DB, `confirm:${id}`);
  return null;
}

/** The name of a session outside the server: made from its hash, which stays here. */
const deviceId = async (tokenHash: string) => (await sha256(`device:${tokenHash}`)).slice(0, 32);

/** Where the person is signed in: this device first, then the ones used last. */
account.get('/me/devices', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT token_hash AS hash, device AS name, seen_at AS seenAt FROM sessions WHERE user_id = ?1 AND expires_at > ?2 ORDER BY token_hash = ?3 DESC, seen_at DESC, created_at DESC')
    .bind(c.var.user.id, Date.now(), c.var.tokenHash).all<{ hash: string; name: string; seenAt: number }>();
  const devices: Device[] = await Promise.all(results.map(async ({ hash, name, seenAt }) => ({ id: await deviceId(hash), name, seenAt, here: hash === c.var.tokenHash })));
  return c.json({ devices });
});

/** Signs another device of the same person out, and its notifications go with it. This one is left through signing out. */
account.delete('/me/devices/:id', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT token_hash AS hash FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(c.var.user.id, c.var.tokenHash).all<{ hash: string }>();
  const ids = await Promise.all(results.map(({ hash }) => deviceId(hash)));
  const at = ids.indexOf(c.req.param('id'));
  // Already signed out: that is what was asked for.
  if (at >= 0) await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash = ?').bind(c.var.user.id, results[at]!.hash).run();
  return c.body(null, 204);
});

account.post('/me/password', async (c) => {
  const body = await readBody(c);
  if (!isKey(body.newKey)) return fail(c, 400, 'invalid_request');
  const denied = await confirmPassword(c, body.key);
  if (denied) return denied;
  const salt = randomHex(16);
  // Every other device is signed out.
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET salt = ?, password_hash = ?, recovery_hash = '', recovery_until = 0 WHERE id = ?").bind(salt, await hashKey(salt, body.newKey), c.var.user.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(c.var.user.id, c.var.tokenHash),
  ]);
  return c.body(null, 204);
});

/** Letters in a day: the free plan of the mail service allows 100. Kept apart, so a flood of new accounts leaves some for forgotten passwords. */
const LETTERS = { verify: 65, recover: 25 };

/** The app on the computer of a developer, with no mail service: nothing is sent, so nothing is limited, and the code is always the same.
 * An account that is open anyway stays unconfirmed, so the window can be tried again and again. Never true on the site. */
const isWorkshop = (c: Context<AppEnv>) => !c.env.RESEND_KEY && ['localhost', '127.0.0.1'].includes(new URL(c.req.url).hostname);
const WORKSHOP_CODE = '123456';

/** Sends a code to the email of the account. A new one replaces the one before. */
account.post('/me/verify/send', async (c) => {
  const { user } = c.var;
  if (user.verified) return c.body(null, 204);
  const db = c.env.DB;
  const local = isWorkshop(c);
  // Somebody could register with the email of another person: that person must not get letter after letter.
  if (!local && (!(await allowAttempt(db, `verify-send:${user.id}`, 3, 60 * MINUTE)) || !(await allowAttempt(db, `verify-letters:${clientNetwork(c, 48)}`, Number(c.env.LETTER_LIMIT), DAY)))) {
    return fail(c, 429, 'too_many_attempts');
  }
  if (!local && !(await allowAttempt(db, 'verify-letters', LETTERS.verify, DAY))) return fail(c, 503, 'mail_unavailable');
  const code = local ? WORKSHOP_CODE : String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0');
  await db.prepare('UPDATE users SET verify_hash = ?, verify_until = ? WHERE id = ? AND verified_at = 0')
    .bind(await hashVerify(user.id, code), Date.now() + 15 * MINUTE, user.id).run();
  return local || (await mailCode(c.env, user.email, code, user.locale)) ? c.body(null, 204) : fail(c, 503, 'mail_unavailable');
});

account.post('/me/verify', async (c) => {
  const { code } = await readBody(c);
  const { id, verified, locked } = c.var.user;
  if (verified) return c.json({ user: c.var.user });
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return fail(c, 400, 'verify_code_shape', 'code');
  const local = isWorkshop(c);
  if (local && !locked) return code === WORKSHOP_CODE ? c.json({ user: c.var.user }) : fail(c, 400, 'wrong_verify_code', 'code');
  if (!local && !(await allowAttempt(c.env.DB, `verify:${id}`, 5, 15 * MINUTE))) return fail(c, 429, 'too_many_attempts');
  // One statement checks and takes away the code, so it works once.
  const user = await c.env.DB
    .prepare(`UPDATE users SET verified_at = ?1, verify_hash = '', verify_until = 0 WHERE id = ?2 AND verify_hash = ?3 AND verify_until > ?1 RETURNING ${USER_COLUMNS}`)
    .bind(Date.now(), id, await hashVerify(id, code)).first<User>();
  return user ? c.json({ user }) : fail(c, 400, 'wrong_verify_code', 'code');
});

/** Erases every record, also those that come again, every transfer and card, so cash is 0 again. The account, its categories and settings stay. */
account.delete('/me/data', async (c) => {
  const denied = await confirmPassword(c, (await readBody(c)).key);
  if (denied) return denied;
  const { id } = c.var.user;
  await c.env.DB.batch(['transactions', 'transfers', 'wallets', 'repeats', 'goals'].map((table) => c.env.DB.prepare(`DELETE FROM ${table} WHERE user_id = ?`).bind(id)));
  return c.body(null, 204);
});

account.delete('/me', async (c) => {
  const denied = await confirmPassword(c, (await readBody(c)).key);
  if (denied) return denied;
  await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(c.var.user.id).run();
  clearCookie(c);
  return c.body(null, 204);
});
