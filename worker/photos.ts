import { Hono } from 'hono';
import { PHOTO_BYTES } from '../shared/validation';
import type { AppEnv } from './env';
import { fail, readBody, requireUser } from './http';
import { allowAttempt, randomHex } from './security';

/** As text in JSON a photo is a third larger; the rest is for the JSON itself. */
export const PHOTO_BODY = Math.ceil(PHOTO_BYTES / 3) * 4 + 100;

export const photos = new Hono<AppEnv>();
photos.use('/me/photo', requireUser);
photos.use('/photos/*', requireUser);

/** The bytes of a JPEG, or null for anything else. */
function readPhoto(value: unknown): Uint8Array | null {
  if (typeof value !== 'string' || !value) return null;
  try {
    const bytes = Uint8Array.from(atob(value), (letter) => letter.charCodeAt(0));
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    return jpeg && bytes.length <= PHOTO_BYTES ? bytes : null;
  } catch {
    return null;
  }
}

photos.put('/me/photo', async (c) => {
  const bytes = readPhoto((await readBody(c)).photo);
  if (!bytes) return fail(c, 400, 'photo_unreadable');
  const { user } = c.var;
  if (!(await allowAttempt(c.env.DB, `photo:${user.id}`, 30, 3_600_000))) return fail(c, 429, 'too_many_attempts');
  const photo = randomHex(16);
  await c.env.DB.prepare('INSERT INTO photos (user_id, version, data) VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET version = excluded.version, data = excluded.data')
    .bind(user.id, photo, bytes).run();
  return c.json({ user: { ...user, photo } });
});

photos.delete('/me/photo', async (c) => {
  await c.env.DB.prepare('DELETE FROM photos WHERE user_id = ?').bind(c.var.user.id).run();
  return c.json({ user: { ...c.var.user, photo: '' } });
});

/** Only for the person in the photo and for the admin. */
photos.get('/photos/:version', async (c) => {
  const { user } = c.var;
  const row = await c.env.DB.prepare('SELECT data FROM photos WHERE version = ?1 AND (user_id = ?2 OR ?3 = 1)')
    .bind(c.req.param('version'), user.id, user.admin).first<{ data: number[] }>();
  if (!row) return fail(c, 404, 'not_found');
  return c.body(new Uint8Array(row.data), 200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' });
});
