import type { Need } from '../../shared/categories';
import { comparisonEnd, dayGridRange, daysBetween, periodRange, shiftPeriod } from '../../shared/dates';
import { conversionFactor, convert } from '../../shared/money';
import type { Copy, PeriodView, SeriesPoint, Summary, Totals, Transaction, TransactionPage, Transfer, Wallet } from '../../shared/types';
import type { WalletId } from '../../shared/wallets';

/**
 * What the server would answer, counted on the device from the copy kept there. The rules are those of worker/summary.ts,
 * transactions.ts, transfers.ts and wallets.ts; e2e/api.spec.ts compares the two.
 */

/** A record or a transfer that was added, changed or deleted, as it is sent to the server */
export interface Change {
  method: string;
  path: string;
  body?: Record<string, unknown>;
  /** When it was made */
  at: number;
}

type Kept = Copy['records'][number];
type Moved = Copy['transfers'][number];
type Row = Kept | Moved;

const PATH = /^\/(transactions|transfers)(?:\/([^/?]+))?$/;
/** Only these can wait for the internet. Each names its record, so sending it twice does no harm. */
export const canWait = (method: string, path: string) => method !== 'GET' && PATH.test(path);

const later = (one: Row, two: Row) => {
  const [a, b] = [one, two].map((row) => [row.date, row.createdAt, row.id] as const) as [readonly [string, number, string], readonly [string, number, string]];
  const i = a.findIndex((part, at) => part !== b[at]);
  return i < 0 ? 0 : a[i]! < b[i]! ? 1 : -1;
};

/** The copy with the changes in it. A change that is already there changes nothing. */
export function withChanges(copy: Copy, changes: Change[]): Copy {
  if (!changes.length) return copy;
  const main = copy.user.currency;
  const wallets = new Map(copy.wallets.map((wallet) => [wallet.id, { ...wallet }]));
  const records = new Map(copy.records.map((row) => [row.id, row]));
  const transfers = new Map(copy.transfers.map((row) => [row.id, row]));
  /** Puts money into a wallet, or takes it out */
  const move = (id: WalletId | null, own: number) => {
    const wallet = id && wallets.get(id);
    if (!wallet) return;
    wallet.own += own;
    wallet.balance = convert(wallet.own, wallet.rate);
  };
  const count = (row: Kept | undefined, sign: 1 | -1) => row && move(row.wallet, (row.type === 'income' ? sign : -sign) * (row.walletAmount ?? row.amount));
  const carry = (row: Moved | undefined, sign: 1 | -1) => {
    if (!row) return;
    move(row.from.wallet, -sign * row.from.amount);
    move(row.to.wallet, sign * row.to.amount);
  };

  for (const { method, path, body = {}, at } of changes) {
    const [, kind, named] = PATH.exec(path)!;
    const id = named ?? String(body.id);
    if (kind === 'transactions') {
      const old = records.get(id);
      if (method === 'PUT' && !old) continue;
      count(old, -1);
      records.delete(id);
      if (method === 'DELETE') continue;
      const row = recordOf(body, id, old, wallets, main, at);
      records.set(id, row);
      count(row, 1);
    } else {
      const old = transfers.get(id);
      if (method === 'PUT' && !old) continue;
      carry(old, -1);
      transfers.delete(id);
      if (method === 'DELETE') continue;
      const row = transferOf(body, id, old, wallets, main, at);
      transfers.set(id, row);
      carry(row, 1);
    }
  }

  const uses = new Map<string, number>();
  const days = new Map(copy.dates.map((day) => [day.id, day]));
  for (const wallet of wallets.values()) Object.assign(wallet, { count: 0, usedAt: 0, date: days.get(wallet.id)?.date ?? null });
  /** A wallet shows the last day money came in. */
  const came = (id: WalletId | null, { date, createdAt }: Row) => {
    const wallet = id && wallets.get(id);
    if (wallet && createdAt > (days.get(wallet.id)?.setAt ?? 0) && date > (wallet.date ?? '')) wallet.date = date;
  };
  for (const row of transfers.values()) came(row.to.wallet, row);
  for (const row of records.values()) {
    if (row.type === 'income') came(row.wallet, row);
    if (row.categoryId) uses.set(row.categoryId, (uses.get(row.categoryId) ?? 0) + 1);
    const wallet = wallets.get(row.wallet);
    if (wallet) { wallet.count++; wallet.usedAt = Math.max(wallet.usedAt, row.createdAt); }
  }
  return {
    ...copy,
    records: [...records.values()].sort(later),
    transfers: [...transfers.values()].sort(later),
    wallets: [...wallets.values()],
    categories: copy.categories.map((category) => ({ ...category, count: uses.get(category.id) ?? 0 })),
  };
}

function recordOf(body: Record<string, unknown>, id: string, old: Kept | undefined, wallets: Map<WalletId, Wallet>, main: string, at: number): Kept {
  const { type, amount: typed, categoryId, note, date, need } = body as unknown as Transaction;
  const wallet = (body.wallet as WalletId | null) ?? old?.wallet ?? 'cash';
  const purse = wallets.get(wallet);
  const card = purse && purse.currency !== main ? purse : null;
  const inCard = card !== null && body.currency === card.currency;
  // The same sum as before keeps both its values: a new rate is no reason to change an old record.
  const untouched = old && old.wallet === wallet && typed === (inCard ? old.walletAmount : old.amount);
  return {
    id, type, categoryId, note, date, wallet, currency: main,
    amount: untouched ? old.amount : inCard ? convert(typed, card.rate, 1) : typed,
    walletAmount: untouched ? old.walletAmount : !card ? null : inCard ? typed : convert(typed, 1 / card.rate, 1),
    need: type === 'expense' ? need ?? old?.need ?? null : null,
    createdAt: old?.createdAt ?? at,
  };
}

function transferOf(body: Record<string, unknown>, id: string, old: Moved | undefined, wallets: Map<WalletId, Wallet>, main: string, at: number): Moved {
  const { from, to, amount, received, currency, receivedCurrency, note, date } = body as {
    from: WalletId; to: WalletId; amount: number; received: number | null; currency: string; receivedCurrency: string; note: string; date: string;
  };
  const untouched = old && old.from.wallet === from && old.from.amount === amount;
  return {
    id, type: 'transfer', note, date, currency: main,
    amount: untouched ? old.amount : convert(amount, wallets.get(from)?.rate ?? 1, 1),
    from: { wallet: from, amount, currency },
    to: { wallet: to, amount: currency === receivedCurrency ? amount : received ?? amount, currency: receivedCurrency },
    createdAt: old?.createdAt ?? at,
  };
}

/** The answer to a request, or undefined when only the server knows it. */
export function answerFrom(copy: Copy, path: string): unknown {
  const { pathname, searchParams } = new URL(path, 'http://device');
  const query = Object.fromEntries(searchParams);
  if (pathname === '/categories') return { categories: copy.categories };
  if (pathname === '/wallets') return { wallets: copy.wallets, transfers: copy.transfers.length > 0 };
  if (pathname === '/me/rates') return copy.rates ?? undefined;
  if (pathname === '/summary') return summaryOf(copy, query.view as PeriodView, query.period!, query.today!);
  if (pathname === '/transactions') return pageOf(copy, query);
  return undefined;
}

const add = (sums: Totals, { type, amount }: Kept) => { sums[type] += amount; return sums; };
const totals = (rows: Kept[]) => rows.reduce<Totals>(add, { income: 0, expense: 0 });

const needOf = (copy: Copy) => {
  const needs = new Map(copy.categories.map(({ id, need }) => [id, need]));
  return (row: Kept): Need | null => row.need ?? needs.get(row.categoryId ?? '') ?? null;
};

/** Adds up the amounts of the records that have the same key. */
function sumBy<K>(rows: Kept[], keyOf: (row: Kept) => K) {
  const sums = new Map<K, number>();
  for (const row of rows) sums.set(keyOf(row), (sums.get(keyOf(row)) ?? 0) + row.amount);
  return [...sums];
}

function summaryOf(copy: Copy, view: PeriodView, period: string, today: string): Summary {
  const { records } = copy;
  const between = (from: string, to: string) => records.filter(({ date }) => date >= from && date <= to);
  const current = periodRange(view, period);
  const previous = periodRange(view, shiftPeriod(view, period, -1));
  const comparison = comparisonEnd(view, period, today);
  const grid = dayGridRange(view, period, today);
  const now = between(current.from, current.to);
  const series = (rows: Kept[], from: string): SeriesPoint[] => {
    const slots = new Map<number, SeriesPoint>();
    for (const row of rows) {
      const slot = view === 'month' ? Number(row.date.slice(8)) : view === 'year' ? Number(row.date.slice(5, 7)) : daysBetween(from, row.date) + 1;
      if (!slots.has(slot)) slots.set(slot, { slot, income: 0, expense: 0 });
      add(slots.get(slot)!, row);
    }
    return [...slots.values()].sort((a, b) => a.slot - b.slot);
  };
  const spent = now.filter(({ type }) => type === 'expense');
  return {
    view, period,
    allTime: totals(records),
    since: records.at(-1)?.date ?? null,
    current: totals(now),
    previous: totals(between(previous.from, comparison.to)),
    previousIsPartial: comparison.partial,
    series: series(now, current.from),
    previousSeries: series(between(previous.from, previous.to), previous.from),
    categories: (['income', 'expense'] as const)
      .flatMap((type) => sumBy(now.filter((row) => row.type === type), (row) => row.categoryId).map(([categoryId, amount]) => ({ categoryId, type, amount })))
      .sort((a, b) => b.amount - a.amount),
    needs: sumBy(spent, needOf(copy)).map(([need, amount]) => ({ need, amount })),
    days: sumBy(between(grid.from, grid.to).filter(({ type }) => type === 'expense'), ({ date }) => date).map(([date, amount]) => ({ date, amount })).sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}

function pageOf(copy: Copy, query: Record<string, string>): TransactionPage {
  const need = needOf(copy);
  const search = query.q?.trim().slice(0, 100).toLowerCase();
  const matching = new Set((query.matching ?? '').split(',').filter(Boolean));
  const found = copy.records.filter((row) => (!query.type || row.type === query.type)
    && (!query.from || row.date >= query.from) && (!query.to || row.date <= query.to)
    && (!query.category || (query.category === 'none' ? row.categoryId === null : row.categoryId === query.category))
    && (!query.need || need(row) === query.need)
    && (!query.wallet || (query.wallet === 'card' ? row.wallet !== 'cash' : row.wallet === query.wallet))
    && (!search || row.note.toLowerCase().includes(search) || matching.has(row.categoryId ?? '')));
  // Transfers have no type and no category to filter by.
  const plain = !['type', 'from', 'to', 'category', 'need', 'wallet'].some((name) => query[name]);
  const moved = query.transfers && plain ? copy.transfers.filter(({ note }) => !search || query.transfers === 'all' || note.toLowerCase().includes(search)) : [];
  let rows: Row[] = moved.length ? [...found, ...moved].sort(later) : found;
  if (query.cursor) {
    const [date, createdAt, id] = query.cursor.split('|') as [string, string, string];
    rows = rows.filter((row) => later(row, { ...row, date, createdAt: Number(createdAt), id }) > 0);
  }
  const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 40, 1), 100);
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  return {
    items: rows.slice(0, limit).map(({ createdAt: _, ...item }) => item as Transaction | Transfer),
    nextCursor: last ? `${last.date}|${last.createdAt}|${last.id}` : null,
    total: query.cursor ? null : { count: found.length, amount: found.reduce((sum, { amount }) => sum + amount, 0) },
    wallets: query.cursor ? null : sumBy(found, ({ wallet }) => wallet).map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount),
  };
}

/**
 * A record the server has refused, because its card, its category or a currency changed on another device meanwhile.
 * It goes where records of a deleted card or category go. Null when that would not help.
 */
export function mended(change: Change, copy: Copy): Change | null {
  const { body } = change;
  if (!body || !change.path.startsWith('/transactions')) return null;
  const wallet = copy.wallets.find(({ id }) => id === body.wallet) ?? copy.wallets.find(({ id }) => id === 'cash')!;
  const category = copy.categories.find(({ id, type }) => id === body.categoryId && type === body.type);
  const currency = String(body.currency);
  if (currency !== wallet.currency && !copy.rates) return null;
  const amount = currency === wallet.currency ? body.amount : convert(body.amount as number, conversionFactor(copy.rates!.uzs, currency, wallet.currency), 1);
  return { ...change, body: { ...body, wallet: wallet.id, categoryId: category?.id ?? null, currency: wallet.currency, amount } };
}
