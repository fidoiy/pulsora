import { DEBT_STEP } from './categories';
import { addDays, comparisonEnd, dayGridRange, periodRange, shiftPeriod } from './dates';
import { convert } from './money';
import type { Category, Frequent, PeriodView, Transaction } from './types';

/**
 * The rules of records and lists that the server (worker/) and the copy on the device (src/lib/copy.ts) both follow, written once.
 * Only the adding up itself is done twice: by the database there, and in JavaScript here.
 */

/** What a record is worth: in the currency of the person, and in that of its card when the card has one of its own */
export interface Sums { amount: number; walletAmount: number | null }

/** `toCard` is null when the card has no currency of its own. A record is never worth nothing. */
export const sumsOf = (typed: number, toMain: number, toCard: number | null): Sums =>
  ({ amount: convert(typed, toMain, 1), walletAmount: toCard === null ? null : convert(typed, toCard, 1) });

/** The same sum as before keeps both its values: a new rate is no reason to change an old record. `inCard`: typed in the currency of the card */
export const isUntouched = (old: Sums & { wallet: string; currency: string }, { typed, wallet, currency, inCard }: { typed: number; wallet: string; currency: string; inCard: boolean }) =>
  old.wallet === wallet && old.currency === currency && typed === (inCard ? old.walletAmount : old.amount);

/** What a search looks in */
export const searchText = (note: string, person: string) => `${note} ${person}`.trim().toLowerCase();

/* ---------- Lists ---------- */

interface Row { id: string; date: string; createdAt: number }

/** The latest first */
export function later(one: Row, two: Row): number {
  const [a, b] = [one, two].map((row) => [row.date, row.createdAt, row.id] as const) as [readonly [string, number, string], readonly [string, number, string]];
  const i = a.findIndex((part, at) => part !== b[at]);
  return i < 0 ? 0 : a[i]! < b[i]! ? 1 : -1;
}

const PAGE = 40;
/** What a request for a list asks for. `plain`: nothing that a transfer cannot be filtered by */
export function readQuery(query: Record<string, string | undefined>) {
  return {
    limit: Math.min(Math.max(Math.trunc(Number(query.limit)) || PAGE, 1), 100),
    search: query.q?.trim().slice(0, 100).toLowerCase() || null,
    matching: (query.matching ?? '').split(',').filter(Boolean).slice(0, 200),
    plain: !['type', 'from', 'to', 'category', 'need', 'wallet'].some((name) => query[name]),
  };
}

/** One page out of rows that hold at least one more than fits, if there is one */
export function pageOf<T extends Row>(rows: T[], limit: number): { items: Omit<T, 'createdAt'>[]; nextCursor: string | null } {
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  return {
    items: rows.slice(0, limit).map(({ createdAt: _, ...item }) => item),
    nextCursor: last ? `${last.date}|${last.createdAt}|${last.id}` : null,
  };
}

/* ---------- What is written down again and again ---------- */

/** The same record so many times in so many days is offered in the form, a few of each type. */
const [TIMES, DAYS, OFFERED] = [3, 60, 4];
/** No more records than these are looked through, the latest ones. */
export const FREQUENT_ROWS = 1000;
export const frequentSince = (today: string) => addDays(today, -DAYS);

/** `records` with the latest first. Debts are left out: each is with somebody. */
export function frequentOf(records: Transaction[], categories: Pick<Category, 'id' | 'slug'>[], today: string): Frequent[] {
  const debts = new Set(categories.filter(({ slug }) => slug && slug in DEBT_STEP).map(({ id }) => id));
  const since = frequentSince(today);
  const found = new Map<string, { times: number; record: Frequent }>();
  for (const { type, amount, walletAmount, categoryId, note, wallet, need, date, person } of records.slice(0, FREQUENT_ROWS)) {
    if (date < since || person || (categoryId && debts.has(categoryId))) continue;
    const record = { type, amount: walletAmount ?? amount, categoryId, note, wallet, need };
    // How much it was needed and what it was paid from do not make it another one: the latest choice stands. Only a card in a currency of its own counts apart, because its sums are other money.
    const key = JSON.stringify([type, record.amount, categoryId, note.toLowerCase(), walletAmount === null ? null : wallet]);
    const same = found.get(key);
    if (same) same.times++;
    else found.set(key, { times: 1, record });
  }
  const often = [...found.values()].filter(({ times }) => times >= TIMES).sort((a, b) => b.times - a.times).map(({ record }) => record);
  return (['income', 'expense'] as const).flatMap((type) => often.filter((record) => record.type === type).slice(0, OFFERED));
}

/** The stretches of days a summary counts */
export function summaryRanges(view: PeriodView, period: string, today: string) {
  return {
    current: periodRange(view, period),
    previous: periodRange(view, shiftPeriod(view, period, -1)),
    comparison: comparisonEnd(view, period, today),
    grid: dayGridRange(view, period, today),
  };
}
