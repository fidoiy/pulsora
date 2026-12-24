import { Hono } from 'hono';
import type { Copy, Transaction } from '../shared/types';
import { listCategories } from './categories';
import type { AppEnv } from './env';
import { fail } from './http';
import { readRates } from './rates';
import { COLUMNS } from './transactions';
import { listTransfers } from './transfers';
import { listWallets } from './wallets';

export const copy = new Hono<AppEnv>();

/** Everything of the person at once, for their own device. Only a confirmed account gets one. */
copy.get('/', async (c) => {
  const { user } = c.var;
  if (!user.verified) return fail(c, 403, 'unverified');
  const db = c.env.DB;
  const [records, transfers, categories, { wallets }, rates, dates] = await Promise.all([
    db.prepare(`SELECT ${COLUMNS}, created_at AS createdAt FROM transactions WHERE user_id = ? AND currency = ? ORDER BY date DESC, created_at DESC, id DESC`)
      .bind(user.id, user.currency).all<Transaction & { createdAt: number }>(),
    listTransfers(db, user.id, null, null, -1),
    listCategories(db, user.id),
    listWallets(db, user),
    readRates(db),
    db.prepare('SELECT id, date, date_set_at AS setAt FROM wallets WHERE user_id = ?').bind(user.id).all<Copy['dates'][number]>(),
  ]);
  return c.json({
    user, records: records.results, transfers: transfers.map(({ created_at: createdAt, ...transfer }) => ({ ...transfer, createdAt })), categories, wallets, rates, dates: dates.results,
  } satisfies Copy);
});
