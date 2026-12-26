import { messageOf } from '../shared/errors';

/** Writes a failure down for the admin panel, and the admin hears of it (tellAdmin in worker/push.ts). A hundred an hour tell enough: a flood must not fill the database. */
export async function report(db: D1Database, place: string, error: unknown) {
  console.error(place, error);
  await db.prepare('INSERT INTO errors (at, place, message) SELECT ?1, ?2, ?3 WHERE (SELECT count(*) FROM errors WHERE at > ?1 - 3600000) < 100')
    .bind(Date.now(), place, messageOf(error)).run().catch(console.error);
}
