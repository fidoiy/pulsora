import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';

// The types of the worker are checked apart from those of the tests (tsconfig.worker.json).
const { networkOf, removeExpired } = (await import('../worker/security' as string)) as { networkOf: (ip: string, bits?: number) => string; removeExpired: (db: object) => Promise<void> };

it('all addresses of one IPv6 connection count as one, and IPv4 ones each for itself', () => {
  expect(['203.0.113.7', 'local', '::ffff:203.0.113.7'].map((ip) => networkOf(ip))).toEqual(['203.0.113.7', 'local', '::ffff:203.0.113.7']);
  const same = ['2001:db8:1:2::1', '2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd', '2001:db8:1:2:0:0:0:9'];
  expect(new Set(same.map((ip) => networkOf(ip)))).toEqual(new Set(['2001:db8:1:2::/64']));
  expect(['2001:db8::1', '2001:db8:0:0:5::', '::1'].map((ip) => networkOf(ip))).toEqual(['2001:db8:0:0::/64', '2001:db8:0:0::/64', '0:0:0:0::/64']);
  expect(networkOf('2001:db8:1:2::1', 48)).toBe('2001:db8:1::/48');
});

it('only new accounts that nobody confirmed in a day are deleted', async () => {
  const folder = join(import.meta.dirname, '../migrations');
  const base = new DatabaseSync(':memory:');
  for (const file of readdirSync(folder).sort()) base.exec(readFileSync(join(folder, file), 'utf8'));
  const now = Date.now(), HOUR = 3_600_000;
  const add = (id: string, hours: number, mustVerify: number, verified: number) =>
    base.prepare("INSERT INTO users (id, email, name, salt, password_hash, created_at, must_verify, verified_at) VALUES (?1, ?1, '', '', '', ?2, ?3, ?4)").run(id, now - hours * HOUR, mustVerify, verified);
  add('forgotten', 25, 1, 0);
  add('today', 23, 1, 0);
  add('confirmed', 25, 1, 1);
  add('before codes', 9999, 0, 0);
  base.prepare("INSERT INTO attempts (key, count, reset_at) VALUES ('old', 1, ?), ('new', 1, ?)").run(now - 1, now + HOUR);
  const DB = {
    prepare: (sql: string) => ({ bind: (...values: number[]) => () => base.prepare(sql).run(...values) }),
    batch: async (all: (() => void)[]) => all.forEach((run) => run()),
  };
  await removeExpired(DB);
  expect(base.prepare('SELECT id FROM users ORDER BY id').all().map(({ id }) => id)).toEqual(['before codes', 'confirmed', 'today']);
  expect(base.prepare('SELECT key FROM attempts').all().map(({ key }) => key)).toEqual(['new']);
});
