import { Hono } from 'hono';
import { CURRENCIES } from '../shared/money';
import type { Goal, User } from '../shared/types';
import { checkGoal } from '../shared/validation';
import type { AppEnv } from './env';
import { fail, isCurrent, isId, isStale, readBody, versionsOf } from './http';

const MAX_GOALS = 50;

export const goals = new Hono<AppEnv>();

/** Each in the currency it is saved in, whatever the person counts in: dollars put aside are the same dollars tomorrow. */
export async function listGoals(db: D1Database, user: Pick<User, 'id'>): Promise<Goal[]> {
  const { results } = await db.prepare('SELECT id, name, icon, target, saved, currency, rev FROM goals WHERE user_id = ? ORDER BY created_at, id').bind(user.id).all<Goal>();
  return results;
}

goals.get('/', async (c) => c.json({ goals: await listGoals(c.env.DB, c.var.user) }));

/** Adds one or writes over it: the browser names it, so sending it again changes nothing. */
goals.put('/:id', async (c) => {
  const id = c.req.param('id');
  if (!isId(id)) return fail(c, 404, 'not_found');
  const body = await readBody(c);
  const checked = checkGoal(body);
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { name, icon, target, saved } = checked.value;
  const { currency } = body;
  if (typeof currency !== 'string' || !Object.hasOwn(CURRENCIES, currency)) return fail(c, 400, 'invalid_request');
  const db = c.env.DB;
  const userId = c.var.user.id;
  const find = () => db.prepare('SELECT (SELECT COUNT(*) FROM goals WHERE user_id = ?1 AND id <> ?2) AS others, (SELECT rev FROM goals WHERE user_id = ?1 AND id = ?2) AS rev')
    .bind(userId, id).first<{ others: number; rev: string | null }>();
  const known = await find();
  const { seen, rev } = versionsOf(body);
  // One that was there and is not any more was deleted on another device: a change must not bring it back.
  if (known!.rev === null && seen !== null) return fail(c, 404, 'not_found');
  if (known!.rev !== null && isStale(known!.rev, body)) return fail(c, 409, 'record_changed');
  if (known!.others >= MAX_GOALS) return fail(c, 400, 'too_many_goals');
  const { meta } = await db.prepare(
    `INSERT INTO goals (id, user_id, name, icon, target, saved, currency, rev, created_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, COALESCE(?8, ''), ?9 WHERE (SELECT COUNT(*) FROM goals WHERE user_id = ?2 AND id <> ?1) < ?11
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, icon = excluded.icon, target = excluded.target, saved = excluded.saved, currency = excluded.currency, rev = excluded.rev
     WHERE user_id = excluded.user_id AND ${isCurrent('?10', '?8')}`,
  ).bind(id, userId, name, icon, target, saved, currency, rev, Date.now(), seen, MAX_GOALS).run();
  if (meta.changes) return c.body(null, 204);
  if (known!.rev !== null) return fail(c, 409, 'record_changed');
  // Others may have been added in the same moment.
  return (await find())!.others >= MAX_GOALS ? fail(c, 400, 'too_many_goals') : fail(c, 404, 'not_found');
});

goals.delete('/:id', async (c) => {
  const { meta } = await c.env.DB.prepare('DELETE FROM goals WHERE id = ? AND user_id = ?').bind(c.req.param('id'), c.var.user.id).run();
  return meta.changes ? c.body(null, 204) : fail(c, 404, 'not_found');
});
