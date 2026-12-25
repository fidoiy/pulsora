import { Hono } from 'hono';
import { DEBT_SLUGS, debtsOf, type DebtRow } from '../shared/debts';
import type { AppEnv } from './env';

export const debts = new Hono<AppEnv>();

debts.get('/', async (c) => {
  const { user } = c.var;
  const { results } = await c.env.DB.prepare(
    `SELECT categories.slug, amount, person, due, date, transactions.created_at AS createdAt
     FROM categories JOIN transactions ON transactions.category_id = categories.id AND transactions.user_id = ?1 AND currency = ?2
     WHERE categories.user_id = ?1 AND slug IN (SELECT value FROM json_each(?3))`,
  ).bind(user.id, user.currency, JSON.stringify(DEBT_SLUGS)).all<DebtRow>();
  return c.json({ debts: debtsOf(results) });
});
