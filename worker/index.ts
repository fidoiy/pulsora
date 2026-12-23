import { Hono } from 'hono';
import { account } from './account';
import { categories } from './categories';
import type { AppEnv } from './env';
import { fail, protectWrites, requireUser } from './http';
import { summary } from './summary';
import { transactions } from './transactions';

const app = new Hono<AppEnv>().basePath('/api');

app.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
});
app.use('*', protectWrites);

app.route('/', account);
for (const path of ['/transactions', '/categories', '/summary']) {
  app.use(path, requireUser);
  app.use(`${path}/*`, requireUser);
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
