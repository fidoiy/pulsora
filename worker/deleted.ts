/** As long as a device may keep a change it could not send, more or less. */
export const REMEMBERED = 30 * 24 * 60 * 60_000;

/**
 * Notes the ids of what is about to be deleted, one or all of a person: the answer to adding it may have been lost, and then it is sent again.
 * Older ones are not noted, because their adding was answered long ago.
 */
export function remember(db: D1Database, table: 'transactions' | 'transfers', userId: string, id: string | null = null) {
  const now = Date.now();
  return db.prepare(`INSERT OR IGNORE INTO deleted (id, at) SELECT id, ?1 FROM ${table} WHERE user_id = ?2 AND created_at > ?3 AND (?4 IS NULL OR id = ?4)`)
    .bind(now, userId, now - REMEMBERED, id);
}

/** Inside a query: nothing with this id was deleted. */
export const isNotDeleted = (id: string) => `NOT EXISTS (SELECT 1 FROM deleted WHERE id = ${id})`;

/** Deletes one of them. Says whether there was one. */
export async function deleteOne(db: D1Database, table: 'transactions' | 'transfers', userId: string, id: string) {
  const [, gone] = await db.batch([remember(db, table, userId, id), db.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`).bind(id, userId)]);
  return gone!.meta.changes > 0;
}

/** Why something was not added, when its id is known: it was changed or deleted since it came the first time. */
export async function whyNotAdded(db: D1Database, table: 'transactions' | 'transfers', userId: string, id: string, rev: string | null) {
  const row = await db.prepare(`SELECT (SELECT rev FROM ${table} WHERE id = ?1 AND user_id = ?2) AS rev, EXISTS (SELECT 1 FROM deleted WHERE id = ?1) AS deleted`)
    .bind(id, userId).first<{ rev: string | null; deleted: number }>();
  if (row!.rev !== null && rev !== null && row!.rev !== rev) return 'record_changed';
  return row!.rev === null && row!.deleted ? 'not_found' : null;
}
