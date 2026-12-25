import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { describeError } from '../shared/errors';
import { isPage, rightAddress } from '../shared/pages';
import { account } from './account';
import { admin } from './admin';
import { categories } from './categories';
import { copy } from './copy';
import { debts } from './debts';
import type { AppEnv } from './env';
import { frequent } from './frequent';
import { goals } from './goals';
import { fail, protectWrites, requireUser, tellCurrency } from './http';
import { PHOTO_BODY, photos } from './photos';
import { push, tellDevices } from './push';
import { repeats } from './repeats';
import { removeExpired } from './security';
import { summary } from './summary';
import { transactions } from './transactions';
import { transfers } from './transfers';
import { wallets } from './wallets';

const app = new Hono<AppEnv>().basePath('/api');

app.use('*', async (c, next) => {
  await next();
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
});
// Nothing private travels in the open. Only this computer itself, where the app is developed, may do without https.
app.use('*', async (c, next) => {
  const { protocol, hostname } = new URL(c.req.url);
  if (protocol === 'http:' && !['localhost', '127.0.0.1'].includes(hostname)) return fail(c, 403, 'invalid_request');
  await next();
});
app.use('*', protectWrites);
// Counts what really arrives: a request does not have to state its length.
const limit = (maxSize: number) => bodyLimit({ maxSize, onError: (c) => fail(c, 413, 'invalid_request') });
const [usual, photo] = [limit(10_000), limit(PHOTO_BODY)];
app.use('*', (c, next) => (c.req.path === '/api/me/photo' ? photo : usual)(c, next));

app.route('/', account);
app.route('/', photos);
for (const path of ['/transactions', '/categories', '/summary', '/transfers', '/wallets', '/copy', '/debts', '/repeats', '/goals', '/frequent', '/push']) {
  app.use(path, requireUser, tellCurrency);
  app.use(`${path}/*`, requireUser, tellCurrency);
}
app.use('/admin', requireUser);
app.use('/admin/*', requireUser);
app.route('/admin', admin);
app.route('/transactions', transactions);
app.route('/categories', categories);
app.route('/copy', copy);
app.route('/debts', debts);
app.route('/frequent', frequent);
app.route('/goals', goals);
app.route('/push', push);
app.route('/repeats', repeats);
app.route('/summary', summary);
app.route('/transfers', transfers);
app.route('/wallets', wallets);

app.notFound((c) => fail(c, 404, 'not_found'));
app.onError((error, c) => {
  console.error(error);
  const { place, message } = describeError(c.req.method, c.req.path, error);
  // For the monitoring page. A hundred an hour tell enough: a flood must not fill the database.
  c.executionCtx.waitUntil(
    c.env.DB.prepare('INSERT INTO errors (at, place, message) SELECT ?1, ?2, ?3 WHERE (SELECT count(*) FROM errors WHERE at > ?1 - 3600000) < 100')
      .bind(Date.now(), place, message).run().catch(console.error),
  );
  return fail(c, 500, 'server_error');
});

/** The same as in wrangler.jsonc */
const CLEANING = '7 * * * *';

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (/^\/api(\/|$)/.test(url.pathname)) return app.fetch(request, env, context);
    // Right after publishing, a new file may not be everywhere yet. A page in its place would be kept by the browser for a year.
    if (/^\/assets\//.test(url.pathname)) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    const right = rightAddress(url);
    if (right) return new Response(null, { status: 301, headers: { Location: right } });
    // These have files of their own, with their own title and text (vite.config.ts).
    if (['/register', '/privacy'].includes(url.pathname)) return env.ASSETS.fetch(request);
    // Every other address opens the app, which also draws the page that says "not found".
    const shell = new URL('/', url);
    if (isPage(url.pathname)) return env.ASSETS.fetch(new Request(shell, request));
    // Asked without the conditions of the browser: "not changed since" has no text, and would become an empty page here.
    const page = await env.ASSETS.fetch(shell);
    const headers = new Headers(page.headers);
    headers.delete('ETag');
    return new Response(page.body, { status: 404, headers });
  },
  async scheduled({ scheduledTime, cron }, env) {
    // Apart from the notifications, which already ask the database as much as one run may.
    if (cron === CLEANING) await removeExpired(env.DB);
    else await tellDevices(env, scheduledTime);
  },
} satisfies ExportedHandler<AppEnv['Bindings']>;
