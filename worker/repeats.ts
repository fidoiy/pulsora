import { Hono } from 'hono';
import { isDate } from '../shared/dates';
import { conversionFactor, convert, CURRENCIES } from '../shared/money';
import { isEvery, nextDate } from '../shared/repeats';
import type { Repeat, User } from '../shared/types';
import { checkTransaction } from '../shared/validation';
import type { AppEnv } from './env';
import { fail, isId, readBody } from './http';
import { readRates } from './rates';

const MAX_REPEATS = 100;
/** Any day may be planned. */
const NO_LATEST = '9999-12-31';

export const repeats = new Hono<AppEnv>();

/** Each in the currency its wallet has now; one of a card that is gone comes from cash. */
export async function listRepeats(db: D1Database, user: Pick<User, 'id' | 'currency'>): Promise<Repeat[]> {
  const { results } = await db.prepare(
    `SELECT repeats.id, type, repeats.amount, repeats.currency, category_id AS categoryId, note, CASE WHEN wallets.id IS NULL THEN 'cash' ELSE wallet END AS wallet, need, every, day, next, wallets.currency AS card
     FROM repeats LEFT JOIN wallets ON wallets.user_id = repeats.user_id AND wallets.id = repeats.wallet
     WHERE repeats.user_id = ? ORDER BY next, created_at, repeats.id`,
  ).bind(user.id).all<Repeat & { card: string | null }>();
  const rates = results.some(({ card, currency }) => currency !== (card ?? user.currency)) ? await readRates(db) : null;
  return results.map(({ card, ...repeat }) => {
    const currency = card ?? user.currency;
    if (currency === repeat.currency || !rates) return repeat;
    return { ...repeat, currency, amount: convert(repeat.amount, conversionFactor(rates.uzs, repeat.currency, currency), 1) };
  });
}

repeats.get('/', async (c) => c.json({ repeats: await listRepeats(c.env.DB, c.var.user) }));

/** Adds one or writes over it: the browser names it, so sending it again changes nothing. */
repeats.put('/:id', async (c) => {
  const id = c.req.param('id');
  if (!isId(id)) return fail(c, 404, 'not_found');
  const body = await readBody(c);
  const checked = checkTransaction({ ...body, date: body.next }, NO_LATEST);
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { type, amount, categoryId, note, date: next, wallet, need } = checked.value;
  const { every, currency } = body;
  if (!isEvery(every) || typeof currency !== 'string' || !Object.hasOwn(CURRENCIES, currency)) return fail(c, 400, 'invalid_request');
  const day = body.day ?? Number(next.slice(8));
  if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 31) return fail(c, 400, 'invalid_request');
  const db = c.env.DB;
  const userId = c.var.user.id;
  const known = await db.prepare(
    `SELECT (SELECT COUNT(*) FROM repeats WHERE user_id = ?1 AND id <> ?2) AS others, ?3 IS NULL OR EXISTS (SELECT 1 FROM categories WHERE id = ?3 AND user_id = ?1 AND type = ?4) AS category`,
  ).bind(userId, id, categoryId, type).first<{ others: number; category: number }>();
  if (!known!.category) return fail(c, 400, 'invalid_category', 'category');
  if (known!.others >= MAX_REPEATS) return fail(c, 400, 'too_many_repeats');
  const { meta } = await db.prepare(
    `INSERT INTO repeats (id, user_id, type, amount, currency, category_id, note, wallet, need, every, day, next, created_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13 WHERE (SELECT COUNT(*) FROM repeats WHERE user_id = ?2 AND id <> ?1) < ?14
     ON CONFLICT (id) DO UPDATE SET type = excluded.type, amount = excluded.amount, currency = excluded.currency, category_id = excluded.category_id, note = excluded.note,
       wallet = excluded.wallet, need = excluded.need, every = excluded.every, day = excluded.day, next = excluded.next
     WHERE user_id = excluded.user_id`,
  ).bind(id, userId, type, amount, currency, categoryId, note, wallet ?? 'cash', need, every, day, next, Date.now(), MAX_REPEATS).run();
  if (meta.changes) return c.body(null, 204);
  // Others may have been added in the same moment.
  const { others } = (await db.prepare('SELECT COUNT(*) AS others FROM repeats WHERE user_id = ? AND id <> ?').bind(userId, id).first<{ others: number }>())!;
  return others >= MAX_REPEATS ? fail(c, 400, 'too_many_repeats') : fail(c, 404, 'not_found');
});

/** The day `from` is done, recorded or skipped: the next one waits. Asked twice for the same day, it moves once. */
repeats.post('/:id/next', async (c) => {
  const { from } = await readBody(c);
  if (!isDate(from)) return fail(c, 400, 'invalid_request');
  const [id, userId] = [c.req.param('id'), c.var.user.id];
  const row = await c.env.DB.prepare('SELECT every, day FROM repeats WHERE id = ? AND user_id = ?').bind(id, userId).first<Pick<Repeat, 'every' | 'day'>>();
  if (!row) return fail(c, 404, 'not_found');
  await c.env.DB.prepare('UPDATE repeats SET next = ? WHERE id = ? AND user_id = ? AND next = ?').bind(nextDate(row.every, from, row.day), id, userId, from).run();
  return c.body(null, 204);
});

repeats.delete('/:id', async (c) => {
  const { meta } = await c.env.DB.prepare('DELETE FROM repeats WHERE id = ? AND user_id = ?').bind(c.req.param('id'), c.var.user.id).run();
  return meta.changes ? c.body(null, 204) : fail(c, 404, 'not_found');
});
