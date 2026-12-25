import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv } from './env';
import { clearCookie, readSession } from './security';

type FailStatus = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 500 | 503;

/** Every error has the same shape: a code the interface translates, and the form field it belongs to. */
export const fail = (c: Context, status: FailStatus, error: string, field?: string) => c.json({ error, field }, status);

/** An id made by the browser */
export const isId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

/**
 * Whether a change was made on top of the version that is stored. `seen` is the version the person had before them, `rev` the name of the new one:
 * a change sent again after a lost answer finds itself. Pages opened before there were versions send none, and write as they did.
 */
export const isStale = (stored: string, body: Record<string, unknown>) => typeof body.seen === 'string' && body.seen !== stored && body.rev !== stored;
/** The same inside a query, for the moment between reading and writing. Both are parameters, `seen` null when there is none. */
export const isCurrent = (seen: string, rev: string) => `(${seen} IS NULL OR rev = ${seen} OR rev = ${rev})`;
export const versionsOf = (body: Record<string, unknown>) => ({ seen: typeof body.seen === 'string' ? body.seen : null, rev: isId(body.rev) ? body.rev : null });

export async function readBody(c: Context): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await c.req.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const session = await readSession(c);
  if (!session) {
    clearCookie(c);
    return fail(c, 401, 'signed_out');
  }
  // A new account can only confirm its email.
  if (session.user.locked && !c.req.path.startsWith('/api/me/verify')) return fail(c, 403, 'unverified');
  c.set('user', session.user);
  c.set('tokenHash', session.tokenHash);
  await next();
};

/** The currency of the sums in an answer: a page left open learns here that another device has changed it. */
export const tellCurrency: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  c.header('X-Currency', c.var.user.currency);
};

/** Changes are accepted only from our own pages, and only as JSON, which other sites cannot send. */
export const protectWrites: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!['GET', 'HEAD'].includes(c.req.method)) {
    const origin = c.req.header('origin');
    if (!origin || origin !== new URL(c.req.url).origin) return fail(c, 403, 'invalid_request');
    if (!c.req.header('content-type')?.startsWith('application/json')) return fail(c, 415, 'invalid_request');
  }
  await next();
};
