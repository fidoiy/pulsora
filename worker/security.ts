import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { deviceOf, DEVICES_MAX, keepModel } from '../shared/devices';
import type { User } from '../shared/types';
import { REMEMBERED } from './deleted';
import type { AppEnv } from './env';

const DAY = 86_400_000;
const SESSION_LENGTH = 60 * DAY;

const toHex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes as ArrayBuffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

export const randomHex = (bytes = 32) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));

export const sha256 = async (text: string) => toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

/**
 * The browser never sends the password. It sends a 256-bit key made from it with 600,000 rounds
 * of PBKDF2 (src/lib/password.ts), which would not fit the CPU time of a free server.
 * That key is already as hard to guess as a slow hash, so one salted hash is enough here:
 * it makes sure a stolen database does not contain anything that can be used to sign in.
 */
export const hashKey = (salt: string, key: string) => sha256(`${salt}:${key}`);

/** The code is as random as a key, so one hash is enough. */
export const hashRecovery = (code: string) => sha256(`recovery:${code}`);

export const hashVerify = (userId: string, code: string) => sha256(`verify:${userId}:${code}`);

export const isKey = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

export function sameHash(a: string, b: string): boolean {
  let difference = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

const isSecure = (c: Context) => new URL(c.req.url).protocol === 'https:';
const cookieName = (c: Context) => (isSecure(c) ? '__Host-pulsora' : 'pulsora');

function writeCookie(c: Context, token: string, maxAge: number) {
  setCookie(c, cookieName(c), token, { path: '/', httpOnly: true, sameSite: 'Lax', secure: isSecure(c), maxAge });
}

const deviceName = (c: Context) => deviceOf(c.req.header('user-agent') ?? '', c.req.header('sec-ch-ua-model'));

export async function startSession(c: Context<AppEnv>, userId: string) {
  const token = randomHex();
  const now = Date.now();
  const db = c.env.DB;
  const tokenHash = await sha256(token);
  const start = db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, seen_at, device) VALUES (?1, ?2, ?3, ?4, ?3, ?5)').bind(tokenHash, userId, now, now + SESSION_LENGTH, deviceName(c));
  const trim = db.prepare('DELETE FROM sessions WHERE user_id = ?1 AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id = ?1 ORDER BY token_hash = ?2 DESC, seen_at DESC, created_at DESC LIMIT ?3)').bind(userId, tokenHash, DEVICES_MAX);
  // The new cookie takes the place of the old one, so nobody can use that session any more: one browser is one device.
  const old = getCookie(c, cookieName(c));
  await db.batch(old ? [db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(old)), start, trim] : [start, trim]);
  writeCookie(c, token, SESSION_LENGTH / 1000);
}

export const clearCookie = (c: Context) => writeCookie(c, '', 0);

/** What the app knows about the signed-in person. Never the salt or a hash. */
export const USER_COLUMNS = "id, email, name, last_name AS lastName, COALESCE((SELECT version FROM photos WHERE user_id = users.id), '') AS photo, currency, locale, admin, verified_at > 0 AS verified, must_verify = 1 AND verified_at = 0 AS locked, password_hash = '' AS noPassword";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export async function readSession(c: Context<AppEnv>): Promise<{ user: User; tokenHash: string } | null> {
  const token = getCookie(c, cookieName(c));
  if (!token) return null;
  const tokenHash = await sha256(token);
  const now = Date.now();
  const row = await c.env.DB.prepare(
    `SELECT ${USER_COLUMNS}, seen_at, expires_at, here_at, device
     FROM (SELECT user_id, expires_at, seen_at AS here_at, device FROM sessions WHERE token_hash = ? AND expires_at > ?) JOIN users ON id = user_id`,
  )
    .bind(tokenHash, now)
    .first<User & { expires_at: number; seen_at: number; here_at: number; device: string }>();
  if (!row) return null;
  const { expires_at, seen_at, here_at, device, ...user } = row;
  // The admin panel shows this time, so it is right to a minute, without a write for every request.
  if (now - seen_at > MINUTE) {
    c.executionCtx.waitUntil(c.env.DB.prepare('UPDATE users SET seen_at = ?1 WHERE id = ?2 AND seen_at < ?1 - ?3').bind(now, user.id, MINUTE).run());
  }
  // The list of devices shows it right to five minutes.
  const name = keepModel(device, deviceName(c));
  if (now - here_at > 5 * MINUTE || name !== device) {
    c.executionCtx.waitUntil(c.env.DB.prepare('UPDATE sessions SET seen_at = ?, device = ? WHERE token_hash = ?').bind(now, name, tokenHash).run());
  }
  // People who keep using the app stay signed in.
  if (expires_at - now < SESSION_LENGTH / 2) {
    await c.env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').bind(now + SESSION_LENGTH, tokenHash).run();
    writeCookie(c, token, SESSION_LENGTH / 1000);
  }
  return { user, tokenHash };
}

/** Counts one attempt and says whether it is still within the limit. */
export async function allowAttempt(db: D1Database, key: string, limit: number, windowMs: number): Promise<boolean> {
  const now = Date.now();
  const row = await db
    .prepare(
      `INSERT INTO attempts (key, count, reset_at) VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN reset_at <= ?3 THEN 1 ELSE count + 1 END,
         blocked = CASE WHEN reset_at <= ?3 THEN 0 ELSE count + 1 > ?4 END,
         reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END
       RETURNING count`,
    )
    .bind(key, now + windowMs, now, limit)
    .first<{ count: number }>();
  return (row?.count ?? 1) <= limit;
}

export const clearAttempts = (db: D1Database, key: string) => db.prepare('DELETE FROM attempts WHERE key = ?').bind(key).run();

/** Every hour (`triggers` in wrangler.jsonc). An account whose email nobody confirmed in a day goes too, so nobody can hold the email of another person; the ones made before codes stay. */
export async function removeExpired(db: D1Database) {
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM attempts WHERE reset_at <= ?').bind(now),
    db.prepare('DELETE FROM errors WHERE at <= ?').bind(now - 30 * 24 * HOUR),
    db.prepare('DELETE FROM deleted WHERE at <= ?').bind(now - REMEMBERED),
    db.prepare('DELETE FROM users WHERE must_verify = 1 AND verified_at = 0 AND admin = 0 AND created_at <= ?').bind(now - 24 * HOUR),
  ]);
}

/**
 * What the limits count as one visitor. An IPv4 address as it is; of an IPv6 one only its beginning, because the rest is
 * chosen freely by whoever has the connection: 64 bits are one home or phone, 48 the most one customer usually gets.
 */
export function networkOf(ip: string, bits: 64 | 48 = 64): string {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [start = '', end] = ip.toLowerCase().split('::');
  const [head, tail] = [start, end ?? ''].map((part) => (part ? part.split(':') : []));
  const groups = end === undefined ? head! : [...head!, ...Array<string>(Math.max(0, 8 - head!.length - tail!.length)).fill('0'), ...tail!];
  return `${groups.slice(0, bits / 16).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/${bits}`;
}

export const clientNetwork = (c: Context, bits?: 64 | 48) => networkOf(c.req.header('cf-connecting-ip') ?? 'local', bits);
