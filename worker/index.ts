import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { account } from './account';
import { categories } from './categories';
import type { AppEnv } from './env';
import { fail, protectWrites, requireUser, tellCurrency } from './http';
import { summary } from './summary';
import { transactions } from './transactions';

const app = new Hono<AppEnv>().basePath('/api');

app.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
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
app.use('*', bodyLimit({ maxSize: 10_000, onError: (c) => fail(c, 413, 'invalid_request') }));

app.route('/', account);
for (const path of ['/transactions', '/categories', '/summary']) {
  app.use(path, requireUser, tellCurrency);
  app.use(`${path}/*`, requireUser, tellCurrency);
}
app.route('/transactions', transactions);
app.route('/categories', categories);
app.route('/summary', summary);

app.notFound((c) => fail(c, 404, 'not_found'));
app.onError((error, c) => {
  console.error(error);
  return fail(c, 500, 'server_error');
});

export default app;
