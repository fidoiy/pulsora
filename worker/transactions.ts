import { Hono, type Context } from 'hono';
import { NEEDS } from '../shared/categories';
import { isDate, latestToday } from '../shared/dates';
import { isUntouched, later, pageOf, readQuery, searchText, sumsOf } from '../shared/ledger';
import type { Transaction, TransactionPage, Transfer } from '../shared/types';
import { MAX_AMOUNT } from '../shared/money';
import { checkTransaction, isType } from '../shared/validation';
import { isWallet, type WalletId } from '../shared/wallets';
import { deleteOne, isNotDeleted, whyNotAdded } from './deleted';
import type { AppEnv } from './env';
import { fail, isCurrent, isId, isStale, readBody, versionsOf } from './http';
import { listTransfers } from './transfers';
import { cardCurrency, factorBetween } from './wallets';

/** How much an expense is needed: as chosen for it by hand, or as its category says */
export const NEED = 'COALESCE(transactions.need, (SELECT categories.need FROM categories WHERE categories.id = transactions.category_id))';

export const COLUMNS = 'id, type, amount, currency, category_id AS categoryId, note, date, wallet, wallet_amount AS walletAmount, need, person, due, rev';

export const transactions = new Hono<AppEnv>();

transactions.get('/', async (c) => {
  const query = c.req.query();
  const { limit, search, matching, plain } = readQuery(query);
  const { user } = c.var;
  const where = ['user_id = ?', 'currency = ?'];
  const values: (string | number)[] = [user.id, user.currency];
  const add = (sql: string, ...params: (string | number)[]) => {
    where.push(sql);
    values.push(...params);
  };

  if (query.type) {
    if (!isType(query.type)) return fail(c, 400, 'invalid_request');
    add('type = ?', query.type);
  }
  for (const [name, sql] of [['from', 'date >= ?'], ['to', 'date <= ?']] as const) {
    if (!query[name]) continue;
    if (!isDate(query[name])) return fail(c, 400, 'invalid_date');
    add(sql, query[name]);
  }
  if (query.category === 'none') add('category_id IS NULL');
  else if (query.category) add('category_id = ?', query.category);
  if (query.need) {
    if (!(NEEDS as readonly string[]).includes(query.need)) return fail(c, 400, 'invalid_request');
    add(`${NEED} = ?`, query.need);
  }
  // All the cards together, or one place alone
  if (query.wallet === 'card') add("wallet <> 'cash'");
  else if (query.wallet) {
    if (!isWallet(query.wallet)) return fail(c, 400, 'invalid_request');
    add('wallet = ?', query.wallet);
  }
  if (search) {
    // Category names are translated in the browser, so it sends the ids of those that match the search.
    add(
      '(instr(note_search, ?) > 0 OR category_id IN (SELECT value FROM json_each(?)))',
      search,
      JSON.stringify(matching),
    );
  }
  const filter = [...where];
  const filterValues = [...values];

  let cursor: [string, number, string] | null = null;
  if (query.cursor) {
    const [date, createdAt, id] = query.cursor.split('|');
    if (!isDate(date) || !Number.isFinite(Number(createdAt)) || !id) return fail(c, 400, 'invalid_request');
    cursor = [date, Number(createdAt), id];
    add('(date, created_at, id) < (?, ?, ?)', date, Number(createdAt), id);
  }
  const list = c.env.DB.prepare(
    `SELECT ${COLUMNS}, created_at AS createdAt FROM transactions WHERE ${where.join(' AND ')}
     ORDER BY date DESC, created_at DESC, id DESC LIMIT ?`,
  ).bind(...values, limit + 1);

  type Row = (Transaction | Transfer) & { createdAt: number };
  // `transfers=1` adds them to the list, never to the totals; with `all` a search does not leave any out. They have no type and no category to filter by.
  const moved = query.transfers && plain ? listTransfers(c.env.DB, user.id, query.transfers !== 'all' ? search : null, cursor, limit + 1) : [];
  let rows: Row[];
  let total: TransactionPage['total'] = null;
  let wallets: TransactionPage['wallets'] = null;
  if (query.cursor) {
    rows = (await list.all<Row>()).results;
  } else {
    const [page, sums] = await c.env.DB.batch([
      list,
      c.env.DB.prepare(`SELECT wallet AS id, COUNT(*) AS count, SUM(amount) AS amount FROM transactions WHERE ${filter.join(' AND ')} GROUP BY wallet ORDER BY amount DESC`)
        .bind(...filterValues),
    ]);
    rows = page!.results as Row[];
    const parts = sums!.results as { id: WalletId; count: number; amount: number }[];
    total = parts.reduce((all, part) => ({ count: all.count + part.count, amount: all.amount + part.amount }), { count: 0, amount: 0 });
    wallets = parts.map(({ id, amount }) => ({ id, amount }));
  }
  const others = await moved;
  if (others.length) rows = [...rows, ...others].sort(later);
  return c.json({ ...pageOf(rows, limit) as Pick<TransactionPage, 'items' | 'nextCursor'>, total, wallets } satisfies TransactionPage);
});

/** A record may only use a category of the same person and of the same type. */
const CATEGORY_IS_VALID = '(?1 IS NULL OR EXISTS (SELECT 1 FROM categories WHERE id = ?1 AND user_id = ?2 AND type = ?3))';

/** Cash is always there; a card has to be added first. */
const walletIsValid = (wallet: string) => `(${wallet} = 'cash' OR EXISTS (SELECT 1 FROM wallets WHERE user_id = ?2 AND id = ${wallet}))`;

/** Why nothing was saved. The currency may have changed between reading the session and saving. */
async function refusal(c: Context<AppEnv>, wallet: string | null, currency: string | undefined) {
  if (currency !== c.var.user.currency) return fail(c, 409, 'currency_changed');
  const missing = wallet && wallet !== 'cash' && !(await c.env.DB.prepare('SELECT 1 FROM wallets WHERE user_id = ? AND id = ?').bind(c.var.user.id, wallet).first());
  return missing ? fail(c, 400, 'wallet_not_found', 'wallet') : fail(c, 400, 'invalid_category', 'category');
}

/** Nobody else has changed the currency of the card since it was read. */
const cardIsSame = (wallet: string, card: string) => `(SELECT currency FROM wallets WHERE user_id = ?2 AND id = ${wallet}) IS ${card}`;

/**
 * One typed sum, in the currency of the person (`amount`) and, when the card has its own, in that one (`walletAmount`).
 * It is typed in the currency of the card; pages opened before cards had one send that of the person.
 */
async function sums(c: Context<AppEnv>, typed: number, currency: unknown, card: string | null) {
  const main = c.var.user.currency;
  const typedIn = currency === undefined ? main : String(currency);
  if (typedIn !== main && typedIn !== card) return fail(c, 409, 'currency_changed');
  const [toMain, toCard] = await Promise.all([factorBetween(c.env.DB, typedIn, main), card ? factorBetween(c.env.DB, typedIn, card) : 1]);
  if (toMain === null || toCard === null) return fail(c, 503, 'rates_unavailable');
  const { amount, walletAmount } = sumsOf(typed, toMain, card ? toCard : null);
  if (amount > MAX_AMOUNT || (walletAmount ?? 0) > MAX_AMOUNT) return fail(c, 400, 'amount_too_big', 'amount');
  return { amount, walletAmount, typedIn };
}

/**
 * The form names its record, so sending it again after a lost answer changes that record instead of adding a second one.
 * Only as long as it is still the one that was sent: what was changed or deleted since then stays so.
 */
transactions.post('/', async (c) => {
  const body = await readBody(c);
  const checked = checkTransaction(body, latestToday(Date.now()));
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { type, categoryId, note, date, wallet, need, due } = checked.value;
  const person = checked.value.person ?? '';
  const card = await cardCurrency(c.env.DB, c.var.user.id, wallet ?? 'cash');
  const sum = await sums(c, checked.value.amount, body.currency, card);
  if (sum instanceof Response) return sum;
  const now = Date.now();
  const id = isId(body.id) ? body.id : crypto.randomUUID();
  const { rev } = versionsOf(body);
  const transaction = await c.env.DB.prepare(
    `INSERT INTO transactions (id, user_id, type, amount, currency, category_id, note, date, created_at, updated_at, origin_amount, origin_currency, note_search, wallet, wallet_amount, need, person, due, rev)
     SELECT ?4, ?2, ?3, ?5, ?6, ?1, ?7, ?8, ?9, ?9, ?12, ?13, ?10, ?11, ?14, ?16, ?17, ?18, ?19
     WHERE ${CATEGORY_IS_VALID} AND ${walletIsValid('?11')} AND ${cardIsSame('?11', '?15')} AND EXISTS (SELECT 1 FROM users WHERE id = ?2 AND currency = ?6) AND ${isNotDeleted('?4')}
     ON CONFLICT (id) DO UPDATE SET type = excluded.type, amount = excluded.amount, currency = excluded.currency, category_id = excluded.category_id,
       note = excluded.note, date = excluded.date, updated_at = excluded.updated_at, origin_amount = excluded.origin_amount,
       origin_currency = excluded.origin_currency, note_search = excluded.note_search, wallet = excluded.wallet, wallet_amount = excluded.wallet_amount, need = excluded.need,
       person = excluded.person, due = excluded.due, rev = excluded.rev
     WHERE user_id = excluded.user_id AND (?19 = '' OR rev = ?19)
     RETURNING ${COLUMNS}`,
  )
    .bind(categoryId, c.var.user.id, type, id, sum.amount, c.var.user.currency, note, date, now, searchText(note, person), wallet ?? 'cash', checked.value.amount, sum.typedIn, sum.walletAmount, card, need, person, due, rev ?? '')
    .first<Transaction>();
  if (transaction) return c.json({ transaction }, 201);
  const known = await whyNotAdded(c.env.DB, 'transactions', c.var.user.id, id, rev);
  if (known) return fail(c, known === 'not_found' ? 404 : 409, known);
  const user = await c.env.DB.prepare('SELECT currency FROM users WHERE id = ?').bind(c.var.user.id).first<{ currency: string }>();
  return refusal(c, wallet, user?.currency);
});

transactions.put('/:id', async (c) => {
  const body = await readBody(c);
  const checked = checkTransaction(body, latestToday(Date.now()));
  if (!checked.ok) return fail(c, 400, checked.error, checked.field);
  const { type, amount: typed, categoryId, note, date, wallet, need } = checked.value;
  const id = c.req.param('id');
  const find = () => c.env.DB.prepare('SELECT amount, currency, wallet, wallet_amount AS walletAmount, person, due, rev FROM transactions WHERE id = ? AND user_id = ?')
    .bind(id, c.var.user.id).first<Pick<Transaction, 'amount' | 'currency' | 'wallet' | 'walletAmount' | 'person' | 'due' | 'rev'>>();
  const old = await find();
  if (!old) return fail(c, 404, 'not_found');
  if (isStale(old.rev, body)) return fail(c, 409, 'record_changed');
  const { seen, rev } = versionsOf(body);
  const { person, due } = checked.value.person === null ? old : { person: checked.value.person, due: checked.value.due };
  const place = wallet ?? old.wallet;
  const card = await cardCurrency(c.env.DB, c.var.user.id, place);
  const sum = await sums(c, typed, body.currency, card);
  if (sum instanceof Response) return sum;
  const untouched = isUntouched(old, { typed, wallet: place, currency: c.var.user.currency, inCard: card !== null && sum.typedIn === card });
  const { amount, walletAmount } = untouched ? old : sum;
  // Two sums in the currency of the card may be the same one in that of the person, so there an equal `amount` does not mean that nothing new was typed.
  const keepsOrigin = untouched || sum.typedIn === c.var.user.currency;
  const transaction = await c.env.DB.prepare(
    `UPDATE transactions SET type = ?3, amount = ?5, category_id = ?1, note = ?6, date = ?7, updated_at = ?8, note_search = ?9, wallet = ?11, wallet_amount = ?12, person = ?18, due = ?19, rev = COALESCE(?20, rev),
       need = CASE ?3 WHEN 'expense' THEN COALESCE(?16, need) END,
       origin_amount = CASE WHEN ?17 AND amount = ?5 THEN origin_amount ELSE ?13 END,
       origin_currency = CASE WHEN ?17 AND amount = ?5 THEN origin_currency ELSE ?14 END
     WHERE id = ?4 AND user_id = ?2 AND currency = ?10 AND ${CATEGORY_IS_VALID} AND ${walletIsValid('?11')} AND ${cardIsSame('?11', '?15')} AND ${isCurrent('?21', '?20')}
     RETURNING ${COLUMNS}`,
  )
    .bind(categoryId, c.var.user.id, type, id, amount, note, date, Date.now(), searchText(note, person), c.var.user.currency, place, walletAmount, typed, sum.typedIn, card, need, keepsOrigin ? 1 : 0, person, due, rev, seen)
    .first<Transaction>();
  if (transaction) return c.json({ transaction });
  // Another device may have been faster by a moment.
  const now = await find();
  if (!now) return fail(c, 404, 'not_found');
  if (isStale(now.rev, body)) return fail(c, 409, 'record_changed');
  return refusal(c, wallet, old.currency);
});

transactions.delete('/:id', async (c) => {
  return (await deleteOne(c.env.DB, 'transactions', c.var.user.id, c.req.param('id'))) ? c.body(null, 204) : fail(c, 404, 'not_found');
});
