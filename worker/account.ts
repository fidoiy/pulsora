import { Hono, type Context } from 'hono';
import { DEFAULT_CATEGORIES } from '../shared/categories';
import { CURRENCIES, DEFAULT_CURRENCY } from '../shared/money';
import type { User } from '../shared/types';
import { checkEmail, checkName, normalizeEmail } from '../shared/validation';
import type { AppEnv } from './env';
import { fail, readBody, requireUser } from './http';
import {
  allowAttempt, clearAttempts, clearCookie, clientIp, hashKey, isKey, randomHex, readSession, removeExpired, sameHash, sha256,
  startSession,
} from './security';

const MINUTE = 60_000;

export const account = new Hono<AppEnv>();

const isUnique = (error: unknown) => String(error).includes('UNIQUE constraint failed');

account.post('/auth/register', async (c) => {
  const body = await readBody(c);
  const email = normalizeEmail(body.email);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const nameError = checkName(name);
  if (nameError) return fail(c, 400, nameError, 'name');
  const emailError = checkEmail(email);
  if (emailError) return fail(c, 400, emailError, 'email');
  if (!isKey(body.key)) return fail(c, 400, 'invalid_request');
  if (!(await allowAttempt(c.env.DB, `register:${clientIp(c)}`, Number(c.env.REGISTER_LIMIT), 60 * MINUTE))) {
    return fail(c, 429, 'too_many_attempts');
  }

  const user: User = { id: crypto.randomUUID(), email, name, currency: DEFAULT_CURRENCY, locale: 'en' };
  const salt = randomHex(16);
  const now = Date.now();
  const defaults = DEFAULT_CATEGORIES.map((category, position) => ({ ...category, position, id: crypto.randomUUID() }));
  try {
    // One batch is one transaction: an account never exists without its categories.
    await c.env.DB.batch([
      c.env.DB.prepare(
        'INSERT INTO users (id, email, name, salt, password_hash, currency, locale, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).bind(user.id, email, name, salt, await hashKey(salt, body.key), user.currency, user.locale, now),
      c.env.DB.prepare(
        `INSERT INTO categories (id, user_id, type, slug, icon, color, position, created_at)
         SELECT value ->> 'id', ?1, value ->> 'type', value ->> 'slug', value ->> 'icon', value ->> 'color', value ->> 'position', ?2
         FROM json_each(?3)`,
      ).bind(user.id, now, JSON.stringify(defaults)),
    ]);
  } catch (error) {
    if (isUnique(error)) return fail(c, 409, 'email_taken', 'email');
    throw error;
  }
  await startSession(c, user.id);
  return c.json({ user }, 201);
});

account.post('/auth/login', async (c) => {
  const body = await readBody(c);
  const email = normalizeEmail(body.email);
  if (checkEmail(email) || !isKey(body.key)) return fail(c, 401, 'wrong_credentials');
  const db = c.env.DB;
  const ip = clientIp(c);
  const accountKey = `login:${await sha256(`${ip}|${email}`)}`;
  if (!(await allowAttempt(db, accountKey, 10, 15 * MINUTE)) || !(await allowAttempt(db, `login:${ip}`, 200, 15 * MINUTE))) {
    return fail(c, 429, 'too_many_attempts');
  }
  const row = await db
    .prepare('SELECT id, email, name, currency, locale, salt, password_hash FROM users WHERE email = ?')
    .bind(email)
    .first<User & { salt: string; password_hash: string }>();
  // Hash even for an unknown address, so the answer takes the same time.
  const hash = await hashKey(row?.salt ?? 'none', body.key);
  if (!row || !sameHash(hash, row.password_hash)) return fail(c, 401, 'wrong_credentials');
  await clearAttempts(db, accountKey);
  await startSession(c, row.id);
  c.executionCtx.waitUntil(removeExpired(db));
  const { salt: _salt, password_hash: _hash, ...user } = row;
  return c.json({ user });
});

account.post('/auth/logout', async (c) => {
  const session = await readSession(c);
  if (session) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(session.tokenHash).run();
  clearCookie(c);
  return c.body(null, 204);
});

/** Tells the app who is signed in. "Nobody" is a normal answer here, not an error. */
account.get('/session', async (c) => c.json({ user: (await readSession(c))?.user ?? null }));

account.use('/me/*', requireUser);
account.use('/me', requireUser);

account.patch('/me', async (c) => {
  const body = await readBody(c);
  const user = { ...c.var.user };
  if (body.name !== undefined) {
    user.name = typeof body.name === 'string' ? body.name.trim() : '';
    const error = checkName(user.name);
    if (error) return fail(c, 400, error, 'name');
  }
  if (body.currency !== undefined) {
    if (typeof body.currency !== 'string' || !Object.hasOwn(CURRENCIES, body.currency)) return fail(c, 400, 'invalid_request', 'currency');
    user.currency = body.currency;
  }
  if (body.locale !== undefined) {
    if (typeof body.locale !== 'string' || !/^[a-z]{2}$/.test(body.locale)) return fail(c, 400, 'invalid_request', 'locale');
    user.locale = body.locale;
  }
  await c.env.DB.prepare('UPDATE users SET name = ?, currency = ?, locale = ? WHERE id = ?')
    .bind(user.name, user.currency, user.locale, user.id)
    .run();
  return c.json({ user });
});

/** Asks for the password again before anything irreversible. */
async function confirmPassword(c: Context<AppEnv>, key: unknown) {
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

account.post('/me/password', async (c) => {
  const body = await readBody(c);
  if (!isKey(body.newKey)) return fail(c, 400, 'invalid_request');
  const denied = await confirmPassword(c, body.key);
  if (denied) return denied;
  const salt = randomHex(16);
  // Every other device is signed out.
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET salt = ?, password_hash = ? WHERE id = ?').bind(salt, await hashKey(salt, body.newKey), c.var.user.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(c.var.user.id, c.var.tokenHash),
  ]);
  return c.body(null, 204);
});

account.delete('/me', async (c) => {
  const denied = await confirmPassword(c, (await readBody(c)).key);
  if (denied) return denied;
  await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(c.var.user.id).run();
  clearCookie(c);
  return c.body(null, 204);
});
