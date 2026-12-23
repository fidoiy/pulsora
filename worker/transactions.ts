import { Hono } from 'hono';
import { isDate, latestToday } from '../shared/dates';
import type { Transaction, TransactionPage } from '../shared/types';
import { checkTransaction, isType } from '../shared/validation';
import type { AppEnv } from './env';
import { fail, readBody } from './http';

const COLUMNS = 'id, type, amount, currency, category_id AS categoryId, note, date';
const PAGE = 40;

export const transactions = new Hono<AppEnv>();

transactions.get('/', async (c) => {
  const query = c.req.query();
  const { user } = c.var;
  const where = ['user_id = ?', 'currency = ?'];
  const values: (string | number)[] = [user.id, user.currency];
  const add = (sql: string, ...params: (string | number)[]) => {
    where.push(sql);
    values.push(...params);
  };

  if (query.type) {
    if (!isType(query.type)) return fail(c, 400, 'invalid_request');
    add('type = ?', query.type);
  }
  for (const [name, sql] of [['from', 'date >= ?'], ['to', 'date <= ?']] as const) {
    if (!query[name]) continue;
    if (!isDate(query[name])) return fail(c, 400, 'invalid_date');
    add(sql, query[name]);
  }
  if (query.category === 'none') add('category_id IS NULL');
  else if (query.category) add('category_id = ?', query.category);
  const search = query.q?.trim().slice(0, 100);
  if (search) {
    // Category names are translated in the browser, so it sends the ids of those that match the search.
    add(
      '(instr(note_search, ?) > 0 OR category_id IN (SELECT value FROM json_each(?)))',
      search.toLowerCase(),
      JSON.stringify((query.matching ?? '').split(',').filter(Boolean).slice(0, 200)),
    );
  }
  const filter = [...where];
  const filterValues = [...values];

  if (query.cursor) {
    const [date, createdAt, id] = query.cursor.split('|');
    if (!isDate(date) || !Number.isFinite(Number(createdAt)) || !id) return fail(c, 400, 'invalid_request');
    add('(date, created_at, id) < (?, ?, ?)', date, Number(createdAt), id);
  }
  const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || PAGE, 1), 100);
  const list = c.env.DB.prepare(
    `SELECT ${COLUMNS}, created_at FROM transactions WHERE ${where.join(' AND ')}
     ORDER BY date DESC, created_at DESC, id DESC LIMIT ?`,
  ).bind(...values, limit + 1);

  type Row = Transaction & { created_at: number };
  let rows: Row[];
  let total: TransactionPage['total'] = null;
  if (query.cursor) {
    rows = (await list.all<Row>()).results;
  } else {
    const [page, sums] = await c.env.DB.batch([
      list,
      c.env.DB.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS amount FROM transactions WHERE ${filter.join(' AND ')}`)
        .bind(...filterValues),
    ]);
    rows = page!.results as Row[];
    total = sums!.results[0] as { count: number; amount: number };
  }
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  const response: TransactionPage = {
    items: rows.slice(0, limit).map(({ created_at: _, ...item }) => item),
    nextCursor: last ? `${last.date}|${last.created_at}|${last.id}` : null,
    total,
  };
  return c.json(response);
});

/** A record may only use a category of the same person and of the same type. */
const CATEGORY_IS_VALID = '(?1 IS NULL OR EXISTS (SELECT 1 FROM categories WHERE id = ?1 AND user_id = ?2 AND type = ?3))';

const isId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

/** The form names its record, so sending it again after a lost answer changes that record instead of adding a second one. */
transactions.post('/', async (c) => {
  const body = await readBody(c);
  // The amount was typed in a currency that has since been changed on another device.
  if (body.currency !== undefined && body.currency !== c.var.user.currency) return fail(c, 409, 'currency_changed');
  const checked = checkTransaction(body, latestToday(Date.now()));
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { type, amount, categoryId, note, date } = checked.value;
  const now = Date.now();
  const transaction = await c.env.DB.prepare(
    `INSERT INTO transactions (id, user_id, type, amount, currency, category_id, note, date, created_at, updated_at, origin_amount, origin_currency, note_search)
     SELECT ?4, ?2, ?3, ?5, ?6, ?1, ?7, ?8, ?9, ?9, ?5, ?6, ?10
     WHERE ${CATEGORY_IS_VALID} AND EXISTS (SELECT 1 FROM users WHERE id = ?2 AND currency = ?6)
     ON CONFLICT (id) DO UPDATE SET type = excluded.type, amount = excluded.amount, currency = excluded.currency, category_id = excluded.category_id,
       note = excluded.note, date = excluded.date, updated_at = excluded.updated_at, origin_amount = excluded.origin_amount,
       origin_currency = excluded.origin_currency, note_search = excluded.note_search
     WHERE user_id = excluded.user_id
     RETURNING ${COLUMNS}`,
  )
    .bind(categoryId, c.var.user.id, type, isId(body.id) ? body.id : crypto.randomUUID(), amount, c.var.user.currency, note, date, now, note.toLowerCase())
    .first<Transaction>();
  if (transaction) return c.json({ transaction }, 201);
  // The currency may have changed between reading the session and saving.
  const user = await c.env.DB.prepare('SELECT currency FROM users WHERE id = ?').bind(c.var.user.id).first<{ currency: string }>();
  return user?.currency === c.var.user.currency ? fail(c, 400, 'invalid_category', 'category') : fail(c, 409, 'currency_changed');
});

transactions.put('/:id', async (c) => {
  const body = await readBody(c);
  // The amount was typed in a currency that has since been changed on another device.
  if (body.currency !== undefined && body.currency !== c.var.user.currency) return fail(c, 409, 'currency_changed');
  const checked = checkTransaction(body, latestToday(Date.now()));
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { type, amount, categoryId, note, date } = checked.value;
  const id = c.req.param('id');
  const transaction = await c.env.DB.prepare(
    `UPDATE transactions SET type = ?3, amount = ?5, category_id = ?1, note = ?6, date = ?7, updated_at = ?8, note_search = ?9,
       origin_amount = CASE WHEN amount = ?5 THEN origin_amount ELSE ?5 END,
       origin_currency = CASE WHEN amount = ?5 THEN origin_currency ELSE currency END
     WHERE id = ?4 AND user_id = ?2 AND currency = ?10 AND ${CATEGORY_IS_VALID}
     RETURNING ${COLUMNS}`,
  )
    .bind(categoryId, c.var.user.id, type, id, amount, note, date, Date.now(), note.toLowerCase(), c.var.user.currency)
    .first<Transaction>();
  if (transaction) return c.json({ transaction });
  const existing = await c.env.DB.prepare('SELECT currency FROM transactions WHERE id = ? AND user_id = ?').bind(id, c.var.user.id).first<{ currency: string }>();
  if (!existing) return fail(c, 404, 'not_found');
  return existing.currency === c.var.user.currency ? fail(c, 400, 'invalid_category', 'category') : fail(c, 409, 'currency_changed');
});

transactions.delete('/:id', async (c) => {
  const { meta } = await c.env.DB.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
    .bind(c.req.param('id'), c.var.user.id)
    .run();
  return meta.changes ? c.body(null, 204) : fail(c, 404, 'not_found');
});
