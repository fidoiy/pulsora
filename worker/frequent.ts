import { Hono } from 'hono';
import { isDate } from '../shared/dates';
import { FREQUENT_ROWS, frequentOf, frequentSince } from '../shared/ledger';
import type { Category, Transaction } from '../shared/types';
import type { AppEnv } from './env';
import { fail } from './http';
import { COLUMNS } from './transactions';

export const frequent = new Hono<AppEnv>();

/** What the person writes down again and again, offered in the form to be added with one press. */
frequent.get('/', async (c) => {
  const { today } = c.req.query();
  if (!isDate(today)) return fail(c, 400, 'invalid_request');
  const { id, currency } = c.var.user;
  const [records, categories] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT ${COLUMNS} FROM transactions WHERE user_id = ? AND currency = ? AND date >= ? ORDER BY date DESC, created_at DESC, id DESC LIMIT ${FREQUENT_ROWS}`)
      .bind(id, currency, frequentSince(today)),
    c.env.DB.prepare('SELECT id, slug FROM categories WHERE user_id = ?').bind(id),
  ]);
  return c.json({ frequent: frequentOf(records!.results as Transaction[], categories!.results as Pick<Category, 'id' | 'slug'>[], today) });
});
