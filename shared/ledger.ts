import { comparisonEnd, dayGridRange, periodRange, shiftPeriod } from './dates';
import { convert } from './money';
import type { PeriodView } from './types';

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

/** The stretches of days a summary counts */
export function summaryRanges(view: PeriodView, period: string, today: string) {
  return {
    current: periodRange(view, period),
    previous: periodRange(view, shiftPeriod(view, period, -1)),
    comparison: comparisonEnd(view, period, today),
    grid: dayGridRange(view, period, today),
  };
}
