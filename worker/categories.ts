import { Hono } from 'hono';
import type { Category } from '../shared/types';
import { checkCategory, isType } from '../shared/validation';
import type { AppEnv } from './env';
import { fail, readBody } from './http';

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

export async function listCategories(db: D1Database, userId: string) {
  const { results } = await db.prepare(
    `SELECT id, type, slug, name, icon, color, need,
       (SELECT COUNT(*) FROM transactions t WHERE t.category_id = categories.id) AS count
     FROM categories WHERE user_id = ? ORDER BY type, position, created_at`,
  )
    .bind(userId)
    .all<Category>();
  return results;
}
categories.get('/', async (c) => c.json({ categories: await listCategories(c.env.DB, c.var.user.id) }));

categories.post('/', async (c) => {
  const body = await readBody(c);
  if (!isType(body.type)) return fail(c, 400, 'invalid_request');
  const checked = checkCategory(body);
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { name, icon, color, need } = checked.value;
  if (await nameIsTaken(c.env.DB, c.var.user.id, name, body.type)) return fail(c, 409, 'category_exists', 'name');
  const id = crypto.randomUUID();
  try {
    const { meta } = await c.env.DB.prepare(
      `INSERT INTO categories (id, user_id, type, name, icon, color, position, created_at, need)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1000, ?7, ?9
       WHERE (SELECT COUNT(*) FROM categories WHERE user_id = ?2) < ?8`,
    )
      .bind(id, c.var.user.id, body.type, name, icon, color, Date.now(), MAX_CATEGORIES, body.type === 'expense' ? need : null)
      .run();
    if (!meta.changes) return fail(c, 400, 'too_many_categories');
  } catch (error) {
    if (isDuplicate(error)) return fail(c, 409, 'category_exists', 'name');
    throw error;
  }
  const category: Category = { id, type: body.type, slug: null, name, icon, color, need: body.type === 'expense' ? need : null, count: 0 };
  return c.json({ category }, 201);
});

categories.put('/:id', async (c) => {
  const body = await readBody(c);
  const checked = checkCategory(body);
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { name, icon, color, need } = checked.value;
  // A built-in category keeps its translated name unless the person really changed it.
  const keepTranslation = body.keepName === true;
  if (!keepTranslation && (await nameIsTaken(c.env.DB, c.var.user.id, name, null, c.req.param('id')))) return fail(c, 409, 'category_exists', 'name');
  try {
    const { meta } = await c.env.DB.prepare(
      `UPDATE categories SET name = CASE WHEN ?1 AND slug IS NOT NULL THEN name ELSE ?2 END, icon = ?3, color = ?4, need = CASE type WHEN 'expense' THEN COALESCE(?7, need) END
       WHERE id = ?5 AND user_id = ?6`,
    )
      .bind(keepTranslation ? 1 : 0, name, icon, color, c.req.param('id'), c.var.user.id, need)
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
