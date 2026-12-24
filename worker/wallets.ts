import { Hono } from 'hono';
import { isDate, latestToday } from '../shared/dates';
import { conversionFactor, convert, CURRENCIES, MAX_AMOUNT } from '../shared/money';
import type { User, Wallet } from '../shared/types';
import { LIMITS, text } from '../shared/validation';
import { byKind, isWallet, kindOf, type WalletId } from '../shared/wallets';
import type { AppEnv } from './env';
import { fail, readBody } from './http';
import { readRates } from './rates';

export const wallets = new Hono<AppEnv>();

const signed = (amount: string) => `CASE type WHEN 'income' THEN ${amount} ELSE -(${amount}) END`;

/** The factor between two currencies, or null when there are no rates. */
export async function factorBetween(db: D1Database, from: string, to: string) {
  if (from === to) return 1;
  const rates = await readRates(db);
  return rates && conversionFactor(rates.uzs, from, to);
}

/** The currency a card was given, or null when it follows the person. */
export const cardCurrency = async (db: D1Database, userId: string, id: WalletId) =>
  (await db.prepare('SELECT currency FROM wallets WHERE user_id = ? AND id = ?').bind(userId, id).first<{ currency: string | null }>())?.currency ?? null;

export async function listWallets(db: D1Database, user: Pick<User, 'id' | 'currency'>) {
  type Own = { id: string; name: string; amount: number; originAmount: number; currency: string | null; date: string | null };
  type Used = { id: string; amount: number; count: number; usedAt: number; incomeDate: string | null; transfers: number };
  const [own, used, cards] = await db.batch([
    db.prepare('SELECT id, name, amount, origin_amount AS originAmount, currency, date FROM wallets WHERE user_id = ?').bind(user.id),
    db.prepare(
      `SELECT wallet AS id, SUM(${signed('amount')}) AS amount, SUM(is_record) AS count, SUM(1 - is_record) AS transfers, MAX(created_at * is_record) AS usedAt, MAX(CASE WHEN type = 'income' AND created_at > COALESCE(
         (SELECT date_set_at FROM wallets WHERE wallets.user_id = ?1 AND wallets.id = moves.wallet), 0) THEN date END) AS incomeDate
       FROM moves WHERE user_id = ?1 AND currency = ?2 GROUP BY wallet`,
    ).bind(user.id, user.currency),
    db.prepare(
      `SELECT wallet AS id, SUM(${signed('wallet_amount')}) AS amount FROM moves
       WHERE user_id = ?1 AND currency = ?2 AND wallet IN (SELECT id FROM wallets WHERE user_id = ?1 AND currency IS NOT NULL) GROUP BY wallet`,
    ).bind(user.id, user.currency),
  ]);
  const set = new Map((own!.results as Own[]).map((row) => [row.id, row]));
  const records = new Map((used!.results as Used[]).map((row) => [row.id, row]));
  const inCard = new Map((cards!.results as { id: string; amount: number }[]).map((row) => [row.id, row.amount]));
  const rates = [...set.values()].some(({ currency }) => currency && currency !== user.currency) ? await readRates(db) : null;
  const list: Wallet[] = [...new Set<string>(['cash', ...set.keys(), ...records.keys()])].filter(isWallet).sort(byKind).map((id) => {
    const row = set.get(id);
    const sum = (row?.amount ?? 0) + (records.get(id)?.amount ?? 0);
    const currency = row?.currency ?? user.currency;
    const held = row?.currency ? row.originAmount + (inCard.get(id) ?? 0) : sum;
    // Without rates the sum of the day it was entered is the nearest there is.
    const rate = currency === user.currency ? 1 : rates ? conversionFactor(rates.uzs, currency, user.currency) : held ? sum / held : 1;
    const incomeDate = records.get(id)?.incomeDate ?? null;
    const date = row?.date ?? null;
    return {
      id, kind: kindOf(id), name: row?.name ?? '', balance: convert(held, rate), currency, own: held, rate,
      count: records.get(id)?.count ?? 0, usedAt: records.get(id)?.usedAt ?? 0,
      date: date && incomeDate ? (date > incomeDate ? date : incomeDate) : date ?? incomeDate,
    };
  });
  // Whether there is any transfer: somebody without records still sees them in the list.
  return { wallets: list, transfers: [...records.values()].some((row) => row.transfers > 0) };
}
wallets.get('/', async (c) => c.json(await listWallets(c.env.DB, c.var.user)));

/**
 * Says how much a wallet holds now, and adds the card if it is new. A card may also get a name and a currency (`into`).
 * `date` is the day the money came in; without it the day stays as it was.
 * `from` and `currency` are what the person saw, `balance` is in the new currency. Records stay as they are, so income and expenses do not change.
 */
wallets.put('/:id', async (c) => {
  const id = c.req.param('id');
  if (!isWallet(id)) return fail(c, 404, 'wallet_not_found');
  const { user } = c.var;
  const db = c.env.DB;
  const body = await readBody(c);
  const { balance, from, currency } = body;
  const before = await cardCurrency(db, user.id, id);
  const seen = before ?? user.currency;
  if (currency !== seen) return fail(c, 409, 'currency_changed');
  const into = body.into ?? seen;
  if (typeof into !== 'string' || !Object.hasOwn(CURRENCIES, into) || (id === 'cash' && into !== user.currency)) return fail(c, 400, 'invalid_request');
  if (typeof balance !== 'number' || !Number.isSafeInteger(balance)) return fail(c, 400, 'amount_required', 'amount');
  if (typeof from !== 'number' || !Number.isSafeInteger(from)) return fail(c, 400, 'invalid_request');
  const name = body.name === undefined ? null : text(body.name);
  if (name && name.length > LIMITS.wallet) return fail(c, 400, 'too_long', 'name');
  const date = body.date ?? null;
  if (date !== null && !isDate(date)) return fail(c, 400, 'invalid_date', 'date');
  if (date !== null && date > latestToday(Date.now())) return fail(c, 400, 'date_in_future', 'date');
  // The currency of the person needs no note, unless the card has kept it as its own.
  const card = into === user.currency && before !== into ? null : into;
  const factor = await factorBetween(db, into, user.currency);
  if (factor === null) return fail(c, 503, 'rates_unavailable');
  if (Math.abs(balance) > MAX_AMOUNT || Math.abs(convert(balance, factor)) > MAX_AMOUNT) return fail(c, 400, 'amount_too_big', 'amount');

  // Records count in the currency of the card: those typed in it exactly, the others at the rate of today, once.
  const same = card === before;
  const counted = same ? 'wallet_amount' : 'CASE origin_currency WHEN ?7 THEN origin_amount ELSE MAX(1, CAST(ROUND(amount * ?8) AS INTEGER)) END';
  const held = before ? '(SELECT origin_amount FROM wallets WHERE user_id = ?1 AND id = ?2) + own' : 'records + COALESCE((SELECT amount FROM wallets WHERE user_id = ?1 AND id = ?2), 0)';
  // If another device has changed the sum meanwhile, nothing is written.
  const save = db.prepare(
    `INSERT INTO wallets (user_id, id, amount, origin_amount, origin_currency, name, currency, date, date_set_at)
     SELECT ?1, ?2, CAST(ROUND((?3 - counted) * ?9) AS INTEGER), ?3 - counted, ?10, COALESCE(?6, ''), ?7, ?12, CASE WHEN ?12 IS NULL THEN 0 ELSE ?13 END
     FROM (SELECT COALESCE(SUM(${signed('amount')}), 0) AS records, COALESCE(SUM(${signed('wallet_amount')}), 0) AS own,
             COALESCE(SUM(${signed(card ? counted : 'amount')}), 0) AS counted, ?8 AS factor
           FROM moves WHERE user_id = ?1 AND currency = ?4 AND wallet = ?2)
     WHERE EXISTS (SELECT 1 FROM users WHERE id = ?1 AND currency = ?4)
       AND (SELECT currency FROM wallets WHERE user_id = ?1 AND id = ?2) IS ?11 AND ${held} = ?5
     ON CONFLICT (user_id, id) DO UPDATE SET amount = excluded.amount, origin_amount = excluded.origin_amount, origin_currency = excluded.origin_currency,
       name = COALESCE(?6, name), currency = excluded.currency, date = COALESCE(?12, date),
       date_set_at = CASE WHEN ?12 IS NULL THEN date_set_at ELSE ?13 END
     RETURNING id`,
  ).bind(user.id, id, balance, user.currency, from, name, card, 1 / factor, factor, into, before, date, Date.now());
  // Only when the row above was written: then the card has its new currency.
  const recount = same ? [] : [['transactions', ''], ['transfers', 'from_'], ['transfers', 'to_']].map(([table, end]) =>
    db.prepare(
      `UPDATE ${table} SET ${end}wallet_amount = ${card ? `CASE ${end}origin_currency WHEN ?4 THEN ${end}origin_amount ELSE MAX(1, CAST(ROUND(${end}amount * ?5) AS INTEGER)) END` : 'CASE WHEN ?5 THEN NULL END'}
       WHERE user_id = ?1 AND ${end}wallet = ?2 AND currency = ?3 AND (SELECT currency FROM wallets WHERE user_id = ?1 AND id = ?2) IS ?4`,
    ).bind(user.id, id, user.currency, card, 1 / factor));
  const [saved] = await db.batch([save, ...recount]);
  return saved!.results.length ? c.body(null, 204) : fail(c, 409, 'balance_changed');
});

/**
 * Takes a card off the list together with its money. Its records stay in income and expenses:
 * they move to cash, and cash is set lower or higher by as much, so what is there does not change.
 * A transfer keeps its other end, and is gone when that has no card either.
 */
wallets.delete('/:id', async (c) => {
  const id = c.req.param('id');
  if (!isWallet(id) || id === 'cash') return fail(c, 404, 'wallet_not_found');
  const { user } = c.var;
  const [, , removed] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO wallets (user_id, id, amount, origin_amount, origin_currency)
       SELECT id, 'cash', rest, rest, currency FROM (
         SELECT users.id, users.currency, -(SELECT COALESCE(SUM(${signed('amount')}), 0) FROM transactions WHERE user_id = ?1 AND wallet = ?2) AS rest
         FROM wallets AS card JOIN users ON users.id = card.user_id WHERE card.user_id = ?1 AND card.id = ?2) WHERE rest <> 0
       ON CONFLICT (user_id, id) DO UPDATE SET amount = wallets.amount + excluded.amount, origin_amount = wallets.amount + excluded.amount, origin_currency = excluded.origin_currency`,
    ).bind(user.id, id),
    c.env.DB.prepare(`UPDATE transactions SET wallet = 'cash', wallet_amount = NULL WHERE user_id = ? AND wallet = ?`).bind(user.id, id),
    c.env.DB.prepare('DELETE FROM wallets WHERE user_id = ? AND id = ?').bind(user.id, id),
    ...['from_wallet', 'to_wallet'].map((end) => c.env.DB.prepare(`UPDATE transfers SET ${end} = NULL WHERE user_id = ? AND ${end} = ?`).bind(user.id, id)),
    c.env.DB.prepare('DELETE FROM transfers WHERE user_id = ? AND from_wallet IS NULL AND to_wallet IS NULL').bind(user.id),
  ]);
  return removed!.meta.changes ? c.body(null, 204) : fail(c, 404, 'wallet_not_found');
});
