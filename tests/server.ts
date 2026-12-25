import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { CURRENCIES } from '../shared/money';

/** The server itself over a database in memory, with every migration: no network, no wrangler. */
// The types of the worker are checked apart from those of the tests (tsconfig.worker.json).
const worker = (await import('../worker/index' as string)).default as {
  fetch: (request: Request, env: object, context: object) => Promise<Response>;
  scheduled: (event: object, env: object) => Promise<void>;
};
const folder = join(import.meta.dirname, '../migrations');
const migrations = readdirSync(folder).sort().map((file) => readFileSync(join(folder, file), 'utf8'));

export const LOCAL = 'http://localhost', SITE = 'https://pulsora.uz';
export const key = (seed = 'a') => seed.repeat(64);
export const today = new Date().toISOString().slice(0, 10);

export function server(settings: Record<string, string> = {}) {
  const base = new DatabaseSync(':memory:');
  for (const sql of migrations) base.exec(sql);
  const prices: Record<string, number> = { USD: 12_000, EUR: 13_000, RUB: 150, UZS: 1 };
  const rates = { uzs: Object.fromEntries(Object.keys(CURRENCIES).map((code) => [code, prices[code] ?? 1000])), date: '2026-12-23' };
  base.prepare('INSERT INTO rates (id, data, fetched_at) VALUES (1, ?, 9999999999999)').run(JSON.stringify(rates));
  /** The part of D1 the worker uses. */
  const statement = (sql: string, values: SQLInputValue[] = []) => {
    const run = () => {
      const prepared = base.prepare(sql);
      const reads = /^\s*SELECT|\bRETURNING\b/.test(sql);
      const results = reads ? prepared.all(...values).map((row) => ({ ...row })) : [];
      const changes = reads ? results.length : Number(prepared.run(...values).changes);
      return { results, meta: { changes, size_after: 1 } };
    };
    return { bind: (...next: SQLInputValue[]) => statement(sql, next), now: run, all: async () => run(), run: async () => run(), first: async () => run().results[0] ?? null };
  };
  const DB = {
    prepare: (sql: string) => statement(sql),
    batch: async (all: { now: () => object }[]) => {
      base.exec('BEGIN');
      try {
        const done = all.map((one) => one.now());
        base.exec('COMMIT');
        return done;
      } catch (error) {
        base.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const ASSETS = { fetch: async (request: Request | URL) => new Response(`page ${new URL(request instanceof Request ? request.url : request).pathname}`, { headers: { ETag: 'x' } }) };
  const env = { DB, ASSETS, REGISTER_LIMIT: '1000', LETTER_LIMIT: '1000', MAIL_API: 'https://mail.test/', MAIL_FROM: 'Pulsora', ...settings };
  let waiting: Promise<unknown>[] = [];
  const context = { waitUntil: (promise: Promise<unknown>) => { waiting.push(promise); } };
  /** What the server does after its answer */
  const settled = async () => { while (waiting.length) { const now = waiting; waiting = []; await Promise.all(now); } };
  const open = (address: string, init?: RequestInit) => worker.fetch(new Request(address, init), env, context);

  function client(origin = LOCAL) {
    let cookie = '';
    const call = async (method: string, path: string, data?: unknown, headers: Record<string, string> = {}) => {
      const response = await open(`${origin}/api${path}`, {
        method, headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...headers },
        ...(method !== 'GET' && { body: typeof data === 'string' ? data : JSON.stringify(data ?? {}) }),
      });
      await settled();
      const set = response.headers.get('set-cookie');
      if (set) cookie = /Max-Age=0/.test(set) ? '' : set.split(';')[0]!;
      const text = await response.text();
      const json = response.headers.get('content-type')?.includes('json');
      return { status: response.status, body: json ? JSON.parse(text) : text, headers: response.headers };
    };
    /** Only the status and the code of the error, for the many ways to be refused */
    const refused = async (method: string, path: string, data?: unknown) => {
      const { status, body } = await call(method, path, data);
      return [status, body?.error, ...(body?.field ? [body.field] : [])];
    };
    const register = async (email: string, more: object = {}) => {
      const answer = await call('POST', '/auth/register', { name: 'Ali', email, key: key(), ...more });
      base.prepare('UPDATE users SET must_verify = 0, verified_at = 1 WHERE email = ?').run(email);
      return answer.body.user?.id as string;
    };
    const wallet = async (id: string) => (await call('GET', '/wallets')).body.wallets.find((one: { id: string }) => one.id === id);
    return { call, refused, register, wallet };
  }
  const cron = (expression: string) => worker.scheduled({ cron: expression, scheduledTime: Date.now() }, env);
  return { base, client, open, cron };
}
