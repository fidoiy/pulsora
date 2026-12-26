import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { isLocale } from '../shared/locales';
import { checkEmail, LIMITS, normalizeEmail, text } from '../shared/validation';
import { openAccount } from './account';
import type { AppEnv } from './env';
import { report } from './report';
import { allowAttempt, clientNetwork, randomHex, startSession } from './security';

/**
 * Signing in with Google (OpenID Connect): the browser goes to Google and comes back with a code, which the server changes for the name and the email.
 * No script of Google is on our pages, and nothing it gives access to is kept.
 */
export const google = new Hono<AppEnv>();

const ASK = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const MINUTE = 60_000;

export const hasGoogle = (env: AppEnv['Bindings']) => Boolean(env.GOOGLE_ID && env.GOOGLE_SECRET);

/** The address Google sends the person back to. It has to be written in the Google console, letter for letter. */
const backTo = (c: Context) => `${new URL(c.req.url).origin}/api/auth/google/back`;

const fromBase64 = (value: string) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));
const toBase64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** What was sent to Google waits in the browser that asked, so an answer meant for another browser is refused. */
const isSecure = (c: Context) => new URL(c.req.url).protocol === 'https:';
const cookieName = (c: Context) => (isSecure(c) ? '__Host-google' : 'google');
const writeCookie = (c: Context, value: string, maxAge: number) => setCookie(c, cookieName(c), value, { path: '/', httpOnly: true, sameSite: 'Lax', secure: isSecure(c), maxAge });

// Here a person waits for a page, not the app for an answer.
google.onError((error, c) => {
  c.executionCtx.waitUntil(report(c.env.DB, 'Google', error));
  return c.redirect('/login?google=google_failed');
});

google.get('/', async (c) => {
  if (!hasGoogle(c.env)) return c.redirect('/login?google=google_failed');
  const [state, nonce, verifier] = [randomHex(), randomHex(), randomHex()];
  const locale = c.req.query('locale');
  const language = isLocale(locale) ? locale : 'en';
  writeCookie(c, [state, nonce, verifier, language].join('.'), 600);
  return c.redirect(`${ASK}?${new URLSearchParams({
    client_id: c.env.GOOGLE_ID!, redirect_uri: backTo(c), response_type: 'code', scope: 'openid email profile', state, nonce,
    code_challenge: toBase64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))), code_challenge_method: 'S256', prompt: 'select_account', hl: language,
  })}`);
});

interface Person { sub: string; email: string; sure: boolean; name: string; lastName: string }

/** Who came back, or null when Google does not say so. The answer comes straight from Google over https, so its signature needs no check of its own. */
async function askWho(c: Context<AppEnv>, code: string, nonce: string, verifier: string): Promise<Person | null> {
  const answer = await fetch(TOKEN, {
    method: 'POST',
    body: new URLSearchParams({ code, client_id: c.env.GOOGLE_ID!, client_secret: c.env.GOOGLE_SECRET!, redirect_uri: backTo(c), grant_type: 'authorization_code', code_verifier: verifier }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!answer.ok) {
    const { error } = await answer.json<{ error?: string }>().catch(() => ({ error: undefined }));
    // An old or invented code is nobody's fault here; anything else, like a wrong secret, the admin has to know.
    if (error !== 'invalid_grant') throw new Error(`Google answered ${answer.status} ${error ?? ''}`);
    return null;
  }
  const { id_token: token } = await answer.json<{ id_token: string }>();
  const said = JSON.parse(new TextDecoder().decode(fromBase64(token.split('.')[1]!))) as Record<string, unknown>;
  const email = normalizeEmail(said.email);
  if (!ISSUERS.includes(said.iss as string) || said.aud !== c.env.GOOGLE_ID || said.nonce !== nonce || typeof said.exp !== 'number' || said.exp * 1000 <= Date.now()) return null;
  if (typeof said.sub !== 'string' || !said.sub || said.email_verified !== true || checkEmail(email)) return null;
  const [first, last] = [said.given_name, said.family_name].map((part) => text(part).slice(0, LIMITS.name));
  return {
    sub: said.sub, email, name: first || email.split('@')[0]!.slice(0, LIMITS.name), lastName: last!,
    // Only of its own mailboxes does Google know whose they are today. Another address was checked once, maybe years ago.
    sure: email.endsWith('@gmail.com') || (typeof said.hd === 'string' && said.hd !== ''),
  };
}

google.get('/back', async (c) => {
  const [state, nonce, verifier, locale] = (getCookie(c, cookieName(c)) ?? '').split('.');
  writeCookie(c, '', 0);
  const refuse = (error: 'google_failed' | 'google_password' | 'too_many_attempts') => c.redirect(`/login?google=${error}`);
  // Whoever changed their mind at Google simply comes back.
  if (c.req.query('error') === 'access_denied') return c.redirect('/');
  const code = c.req.query('code');
  if (!hasGoogle(c.env) || !state || !nonce || !verifier || c.req.query('state') !== state || !code) return refuse('google_failed');
  const db = c.env.DB;
  if (!(await allowAttempt(db, `login:${clientNetwork(c)}`, 200, 15 * MINUTE))) return refuse('too_many_attempts');
  let person: Person | null;
  try {
    person = await askWho(c, code, nonce, verifier);
  } catch (error) {
    c.executionCtx.waitUntil(report(db, 'Google', error));
    return refuse('google_failed');
  }
  if (!person) return refuse('google_failed');

  // The index holds only people with such a number, and is used only when the query says so.
  const known = await db.prepare("SELECT id FROM users WHERE google_id = ? AND google_id <> ''").bind(person.sub).first<{ id: string }>();
  if (known) {
    await startSession(c, known.id);
    return c.redirect('/');
  }
  const same = await db.prepare('SELECT id, verified_at AS verified, google_id AS google FROM users WHERE email = ?').bind(person.email).first<{ id: string; verified: number; google: string }>();
  if (same) {
    if (!person.sure || same.google) return refuse('google_password');
    await db.batch([
      db.prepare('UPDATE users SET google_id = ? WHERE id = ?').bind(person.sub, same.id),
      // Nobody had confirmed this email: a stranger may have made the account and be waiting for its owner. Their password, codes and devices go.
      ...(same.verified ? [] : [
        db.prepare("UPDATE users SET password_hash = '', recovery_hash = '', recovery_until = 0, verify_hash = '', verify_until = 0, verified_at = ? WHERE id = ?").bind(Date.now(), same.id),
        db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(same.id),
      ]),
    ]);
    await startSession(c, same.id);
    return c.redirect('/');
  }
  if (!(await allowAttempt(db, `register:${clientNetwork(c)}`, Number(c.env.REGISTER_LIMIT), 60 * MINUTE))) return refuse('too_many_attempts');
  // Without a password. An email Google cannot answer for is confirmed with a code, like any other.
  const user = await openAccount(db, { email: person.email, name: person.name, lastName: person.lastName, salt: randomHex(16), hash: '', locale, google: person.sub, verified: person.sure });
  if (!user) return refuse('google_failed');
  await startSession(c, user.id);
  return c.redirect('/');
});
