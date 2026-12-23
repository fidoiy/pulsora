import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { User } from '../shared/types';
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

export async function startSession(c: Context<AppEnv>, userId: string) {
  const token = randomHex();
  const now = Date.now();
  await c.env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), userId, now, now + SESSION_LENGTH)
    .run();
  writeCookie(c, token, SESSION_LENGTH / 1000);
}

export const clearCookie = (c: Context) => writeCookie(c, '', 0);

export async function readSession(c: Context<AppEnv>): Promise<{ user: User; tokenHash: string } | null> {
  const token = getCookie(c, cookieName(c));
  if (!token) return null;
  const tokenHash = await sha256(token);
  const now = Date.now();
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.avatar, u.currency, u.locale, u.recovery_hash <> '' AS recovery, s.expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(tokenHash, now)
    .first<User & { expires_at: number }>();
  if (!row) return null;
  const { expires_at, ...user } = row;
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
         reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END
       RETURNING count`,
    )
    .bind(key, now + windowMs, now)
    .first<{ count: number }>();
  return (row?.count ?? 1) <= limit;
}

export const clearAttempts = (db: D1Database, key: string) => db.prepare('DELETE FROM attempts WHERE key = ?').bind(key).run();

export async function removeExpired(db: D1Database) {
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM attempts WHERE reset_at <= ?').bind(now),
  ]);
}

export const clientIp = (c: Context) => c.req.header('cf-connecting-ip') ?? 'local';
