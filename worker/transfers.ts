import { Hono, type Context } from 'hono';
import { latestToday } from '../shared/dates';
import { convert, MAX_AMOUNT } from '../shared/money';
import type { Transfer } from '../shared/types';
import { checkTransfer } from '../shared/validation';
import type { WalletId } from '../shared/wallets';
import { deleteOne, isNotDeleted, whyNotAdded } from './deleted';
import type { AppEnv } from './env';
import { fail, isCurrent, isId, isStale, readBody, versionsOf } from './http';
import { factorBetween } from './wallets';

export const transfers = new Hono<AppEnv>();

/** One end of a transfer, as it is stored: `own` only for a card with a currency of its own. */
interface Side { wallet: WalletId | null; amount: number; origin: number; originCurrency: string; own: number | null; card: string | null }

const side = (name: 'from' | 'to') => `${name}_wallet AS ${name}Wallet, ${name}_amount AS ${name}Amount, ${name}_origin_amount AS ${name}Origin, ${name}_origin_currency AS ${name}OriginCurrency,
  ${name}_wallet_amount AS ${name}Own, (SELECT wallets.currency FROM wallets WHERE wallets.user_id = transfers.user_id AND wallets.id = ${name}_wallet) AS ${name}Card`;
const COLUMNS = `id, currency, note, date, rev, created_at AS createdAt, ${side('from')}, ${side('to')}`;

type Row = Pick<Transfer, 'id' | 'currency' | 'note' | 'date' | 'rev'> & { createdAt: number } & Record<string, unknown>;

const sideOf = (row: Row, name: 'from' | 'to') => ({
  wallet: row[`${name}Wallet`], amount: row[`${name}Amount`], origin: row[`${name}Origin`], originCurrency: row[`${name}OriginCurrency`], own: row[`${name}Own`], card: row[`${name}Card`],
}) as Side;

/** What the browser gets: each end in the currency of its wallet. A card that is gone has none, so there it is what was typed. */
function shown(row: Row): Transfer & { createdAt: number } {
  const end = (name: 'from' | 'to') => {
    const { wallet, amount, origin, originCurrency, own, card } = sideOf(row, name);
    if (!wallet) return { wallet, amount: origin, currency: originCurrency };
    return own !== null && card ? { wallet, amount: own, currency: card } : { wallet, amount, currency: row.currency };
  };
  const { id, currency, note, date, rev, createdAt } = row;
  return { id, type: 'transfer', amount: row.fromAmount as number, currency, note, date, from: end('from'), to: end('to'), rev, createdAt };
}

/** The latest transfers for the list of records. `search` looks in the notes. */
export async function listTransfers(db: D1Database, userId: string, search: string | null, cursor: [string, number, string] | null, limit: number) {
  const where = ['user_id = ?'];
  const values: (string | number)[] = [userId];
  if (search) { where.push('instr(note_search, ?) > 0'); values.push(search); }
  if (cursor) { where.push('(date, created_at, id) < (?, ?, ?)'); values.push(...cursor); }
  const { results } = await db.prepare(`SELECT ${COLUMNS} FROM transfers WHERE ${where.join(' AND ')} ORDER BY date DESC, created_at DESC, id DESC LIMIT ?`)
    .bind(...values, limit).all<Row>();
  return results.map(shown);
}

const find = (c: Context<AppEnv>, id: string) =>
  c.env.DB.prepare(`SELECT ${COLUMNS} FROM transfers WHERE id = ? AND user_id = ?`).bind(id, c.var.user.id).first<Row>();

/** Adds a transfer or writes over an old one. Nothing is saved when a card or its currency has changed since the form was opened. */
async function save(c: Context<AppEnv>, body: Record<string, unknown>, id: string, old: Row | null, change = false) {
  const checked = checkTransfer(body, latestToday(Date.now()));
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { from, to, amount, received, note, date } = checked.value;
  const { seen, rev } = versionsOf(body);
  const { user } = c.var;
  const db = c.env.DB;
  const { results } = await db.prepare('SELECT id, currency FROM wallets WHERE user_id = ? AND id IN (?, ?)').bind(user.id, from, to).all<{ id: string; currency: string | null }>();
  const cards = new Map(results.map((row) => [row.id, row.currency]));
  for (const [field, wallet] of [['from', from], ['to', to]] as const) if (wallet !== 'cash' && !cards.has(wallet)) return fail(c, 400, 'wallet_not_found', field);
  const currencyOf = (wallet: WalletId) => cards.get(wallet) ?? user.currency;
  if (body.currency !== currencyOf(from) || body.receivedCurrency !== currencyOf(to)) return fail(c, 409, 'currency_changed');

  const same = currencyOf(from) === currencyOf(to);
  if (!same && received === null) return fail(c, 400, 'amount_required', 'received');
  const ends: Side[] = [];
  for (const [name, wallet, typed] of [['from', from, amount], ['to', to, same ? amount : received!]] as const) {
    const card = cards.get(wallet) ?? null;
    // The same sum as before keeps its values: a new rate is no reason to change an old transfer.
    const before = old && sideOf(old, name);
    if (before && before.wallet === wallet && old.currency === user.currency && typed === (card ? before.own : before.amount)) {
      ends.push({ ...before, card });
      continue;
    }
    const factor = await factorBetween(db, currencyOf(wallet), user.currency);
    if (factor === null) return fail(c, 503, 'rates_unavailable');
    const inMain = convert(typed, factor, 1);
    if (inMain > MAX_AMOUNT) return fail(c, 400, 'amount_too_big', name === 'from' ? 'amount' : 'received');
    ends.push({ wallet, amount: inMain, origin: typed, originCurrency: currencyOf(wallet), own: card ? typed : null, card });
  }
  const [a, b] = ends as [Side, Side];
  const present = (wallet: string, card: string) => `(${wallet} = 'cash' OR EXISTS (SELECT 1 FROM wallets WHERE user_id = ?2 AND id = ${wallet})) AND (SELECT currency FROM wallets WHERE user_id = ?2 AND id = ${wallet}) IS ${card}`;
  const saved = await db.prepare(
    `INSERT INTO transfers (id, user_id, currency, from_wallet, from_amount, from_origin_amount, from_origin_currency, from_wallet_amount,
       to_wallet, to_amount, to_origin_amount, to_origin_currency, to_wallet_amount, note, note_search, date, created_at, updated_at, rev)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?17, COALESCE(?21, '')
     WHERE EXISTS (SELECT 1 FROM users WHERE id = ?2 AND currency = ?3) AND ${present('?4', '?18')} AND ${present('?9', '?19')}
       AND (?20 = 0 OR EXISTS (SELECT 1 FROM transfers WHERE id = ?1 AND user_id = ?2 AND ${isCurrent('?22', '?21')})) AND ${isNotDeleted('?1')}
     ON CONFLICT (id) DO UPDATE SET currency = excluded.currency, from_wallet = excluded.from_wallet, from_amount = excluded.from_amount, from_origin_amount = excluded.from_origin_amount,
       from_origin_currency = excluded.from_origin_currency, from_wallet_amount = excluded.from_wallet_amount, to_wallet = excluded.to_wallet, to_amount = excluded.to_amount,
       to_origin_amount = excluded.to_origin_amount, to_origin_currency = excluded.to_origin_currency, to_wallet_amount = excluded.to_wallet_amount,
       note = excluded.note, note_search = excluded.note_search, date = excluded.date, updated_at = excluded.updated_at, rev = COALESCE(?21, transfers.rev)
     WHERE user_id = excluded.user_id AND (?20 = 1 OR ?21 IS NULL OR rev = ?21)
     RETURNING id`,
  ).bind(id, user.id, user.currency, a.wallet, a.amount, a.origin, a.originCurrency, a.own, b.wallet, b.amount, b.origin, b.originCurrency, b.own,
    note, note.toLowerCase(), date, Date.now(), a.card, b.card, change ? 1 : 0, rev, seen).first<{ id: string }>();
  if (saved) return c.json({ transfer: saved }, old ? 200 : 201);
  const known = change ? null : await whyNotAdded(db, 'transfers', user.id, id, rev);
  if (known) return fail(c, known === 'not_found' ? 404 : 409, known);
  // Deleted from another device at the same moment: a change must not bring it back.
  const now = change ? await find(c, id) : null;
  if (change && !now) return fail(c, 404, 'not_found');
  return fail(c, 409, now && isStale(now.rev, body) ? 'record_changed' : 'currency_changed');
}

/** The form names its transfer, so sending it again after a lost answer does not move the money twice. One changed or deleted since then stays so. */
transfers.post('/', async (c) => {
  const body = await readBody(c);
  const id = isId(body.id) ? body.id : crypto.randomUUID();
  return save(c, body, id, await find(c, id));
});

transfers.put('/:id', async (c) => {
  const old = await find(c, c.req.param('id'));
  if (!old) return fail(c, 404, 'not_found');
  // One of its cards is gone: such a transfer can only be read or deleted.
  if (!old.fromWallet || !old.toWallet) return fail(c, 400, 'wallet_not_found');
  const body = await readBody(c);
  if (isStale(old.rev, body)) return fail(c, 409, 'record_changed');
  return save(c, body, old.id, old, true);
});

transfers.delete('/:id', async (c) => {
  return (await deleteOne(c.env.DB, 'transfers', c.var.user.id, c.req.param('id'))) ? c.body(null, 204) : fail(c, 404, 'not_found');
});
