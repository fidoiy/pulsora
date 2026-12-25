import { Hono } from 'hono';
import { isOffered } from '../shared/categories';
import { conversionFactor, convert } from '../shared/money';
import type { Category, User } from '../shared/types';
import { checkCategory, isType } from '../shared/validation';
import type { AppEnv } from './env';
import { fail, readBody } from './http';
import { readRates } from './rates';

const MAX_CATEGORIES = 200;

export const categories = new Hono<AppEnv>();

/** The index of the database sees only Latin capitals, so "Еда" and "еда" are compared here. A category that keeps its name is never refused. */
async function nameIsTaken(db: D1Database, userId: string, name: string, type: string | null, id = '') {
  const { results } = await db.prepare('SELECT id, name FROM categories WHERE user_id = ?1 AND type = COALESCE(?2, (SELECT type FROM categories WHERE id = ?3 AND user_id = ?1))')
    .bind(userId, type, id).all<{ id: string; name: string }>();
  const same = (other: string) => other.toLowerCase() === name.toLowerCase();
  return !results.some((row) => row.id === id && same(row.name)) && results.some((row) => same(row.name));
}

const isDuplicate = (error: unknown) => String(error).includes('UNIQUE constraint failed');

export async function listCategories(db: D1Database, user: Pick<User, 'id' | 'currency'>): Promise<Category[]> {
  const { results } = await db.prepare(
    `SELECT id, type, slug, name, icon, color, need, limit_amount AS typedLimit, limit_currency AS typedIn, for_limit AND limit_amount IS NULL AS leftOver,
       (SELECT COUNT(*) FROM transactions t WHERE t.category_id = categories.id) AS count
     FROM categories WHERE user_id = ? ORDER BY type, position, created_at`,
  )
    .bind(user.id)
    .all<Omit<Category, 'limit' | 'leftOver'> & { leftOver: number; typedLimit: number | null; typedIn: string | null }>();
  const rates = results.some(({ typedIn }) => typedIn && typedIn !== user.currency) ? await readRates(db) : null;
  return results.map(({ typedLimit, typedIn, leftOver, ...category }) => ({
    ...category,
    leftOver: Boolean(leftOver),
    // Without rates a limit in another currency would be a wrong number, so there is none.
    limit: !typedLimit || typedIn === user.currency ? typedLimit : rates && convert(typedLimit, conversionFactor(rates.uzs, typedIn!, user.currency), 1),
  }));
}
categories.get('/', async (c) => c.json({ categories: await listCategories(c.env.DB, c.var.user) }));

categories.post('/', async (c) => {
  const body = await readBody(c);
  if (!isType(body.type)) return fail(c, 400, 'invalid_request');
  const checked = checkCategory(body);
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { name, icon, color, need } = checked.value;
  const limit = body.type === 'expense' ? checked.value.limit ?? null : null;
  const forLimit = body.forLimit === true && limit !== null;
  if (!forLimit) {
    // One left over from a limit is not offered any more, so its name is free: it becomes a category like any other, with its old records.
    const left = (await listCategories(c.env.DB, c.var.user)).find((one) => one.type === body.type && !isOffered(one) && one.name.toLowerCase() === name.toLowerCase());
    if (left) {
      await c.env.DB.prepare('UPDATE categories SET name = ?1, icon = ?2, color = ?3, need = ?4, limit_amount = ?7, limit_currency = CASE WHEN ?7 IS NOT NULL THEN ?8 END, for_limit = 0 WHERE id = ?5 AND user_id = ?6')
        .bind(name, icon, color, need, left.id, c.var.user.id, limit, c.var.user.currency).run();
      return c.json({ category: { ...left, name, icon, color, need, limit, leftOver: false } satisfies Category }, 201);
    }
  }
  if (await nameIsTaken(c.env.DB, c.var.user.id, name, body.type)) return fail(c, 409, 'category_exists', 'name');
  const id = crypto.randomUUID();
  try {
    const { meta } = await c.env.DB.prepare(
      `INSERT INTO categories (id, user_id, type, name, icon, color, position, created_at, need, limit_amount, limit_currency, for_limit)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1000, ?7, ?9, ?10, CASE WHEN ?10 IS NOT NULL THEN ?11 END, ?12
       WHERE (SELECT COUNT(*) FROM categories WHERE user_id = ?2) < ?8`,
    )
      .bind(id, c.var.user.id, body.type, name, icon, color, Date.now(), MAX_CATEGORIES, body.type === 'expense' ? need : null, limit, c.var.user.currency, forLimit ? 1 : 0)
      .run();
    if (!meta.changes) return fail(c, 400, 'too_many_categories');
  } catch (error) {
    if (isDuplicate(error)) return fail(c, 409, 'category_exists', 'name');
    throw error;
  }
  const category: Category = { id, type: body.type, slug: null, name, icon, color, need: body.type === 'expense' ? need : null, count: 0, limit, leftOver: false };
  return c.json({ category }, 201);
});

categories.put('/:id', async (c) => {
  const body = await readBody(c);
  const checked = checkCategory(body);
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { name, icon, color, need } = checked.value;
  const { limit } = checked.value;
  // Another device may have changed the currency since the limit was typed.
  if (limit && body.currency !== undefined && body.currency !== c.var.user.currency) return fail(c, 409, 'currency_changed');
  // A built-in category keeps its translated name unless the person really changed it.
  const keepTranslation = body.keepName === true;
  if (!keepTranslation && (await nameIsTaken(c.env.DB, c.var.user.id, name, null, c.req.param('id')))) return fail(c, 409, 'category_exists', 'name');
  try {
    const { meta } = await c.env.DB.prepare(
      `UPDATE categories SET name = CASE WHEN ?1 AND slug IS NOT NULL THEN name ELSE ?2 END, icon = ?3, color = ?4, need = CASE type WHEN 'expense' THEN COALESCE(?7, need) END,
         limit_amount = CASE WHEN ?8 THEN ?9 ELSE limit_amount END, limit_currency = CASE WHEN ?8 THEN CASE WHEN ?9 IS NOT NULL THEN ?10 END ELSE limit_currency END
       WHERE id = ?5 AND user_id = ?6`,
    )
      .bind(keepTranslation ? 1 : 0, name, icon, color, c.req.param('id'), c.var.user.id, need, limit === undefined ? 0 : 1, limit ?? null, c.var.user.currency)
      .run();
    if (!meta.changes) return fail(c, 404, 'not_found');
  } catch (error) {
    if (isDuplicate(error)) return fail(c, 409, 'category_exists', 'name');
    throw error;
  }
  return c.body(null, 204);
});

/** Records of a deleted category stay and become "Uncategorized". */
categories.delete('/:id', async (c) => {
  const row = await c.env.DB.prepare('DELETE FROM categories WHERE id = ? AND user_id = ? RETURNING id')
    .bind(c.req.param('id'), c.var.user.id)
    .first();
  return row ? c.body(null, 204) : fail(c, 404, 'not_found');
});
