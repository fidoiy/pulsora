import type { CalendarView, PeriodView } from './types';

/** Dates travel as plain "YYYY-MM-DD" strings. They compare and sort correctly as text. */
const pad = (n: number, size = 2) => String(n).padStart(size, '0');

export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number) as [number, number, number];
  return year >= 1970 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

export const toDateString = (d: Date) => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The latest date it can be anywhere on Earth right now (UTC+14). */
export const latestToday = (now: number) => new Date(now + 14 * 3_600_000).toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** The bank sets none on days off; the longest holidays are shorter than this. */
export const ratesAreOld = (date: string | null, today: string) => !date || daysBetween(date, today) > 10;

/** The key of a stretch of days: "2026-11-05_2026-12-10" */
export const rangeKey = (from: string, to: string) => `${from}_${to}`;

/** Checks a period key: "2026-12" for a month, "2026" for a year, two dates for a range. */
export function isPeriod(view: PeriodView, key: string): boolean {
  if (view === 'range') {
    const [from, to, ...rest] = key.split('_');
    return isDate(from) && isDate(to) && from <= to && rest.length === 0;
  }
  return isDate(view === 'month' ? `${key}-01` : `${key}-01-01`);
}

export const periodOf = (view: CalendarView, date: string) => date.slice(0, view === 'month' ? 7 : 4);

export function shiftPeriod(view: PeriodView, key: string, by: number): string {
  if (view === 'year') return pad(Number(key) + by, 4);
  if (view === 'range') {
    // The same number of days, right before or right after.
    const { from, to, slots } = periodRange(view, key);
    return rangeKey(addDays(from, by * slots), addDays(to, by * slots));
  }
  const [y, m] = key.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + by;
  return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1)}`;
}

export function periodRange(view: PeriodView, key: string): { from: string; to: string; slots: number } {
  if (view === 'year') return { from: `${key}-01-01`, to: `${key}-12-31`, slots: 12 };
  if (view === 'range') {
    const [from, to] = key.split('_') as [string, string];
    return { from, to, slots: daysBetween(from, to) + 1 };
  }
  const [y, m] = key.split('-').map(Number) as [number, number];
  const slots = daysInMonth(y, m);
  return { from: `${key}-01`, to: `${key}-${pad(slots)}`, slots };
}

/**
 * The last day of the previous period that is fair to compare with.
 * On 23 December, December is compared with 1-23 November, not with all of it.
 */
export function comparisonEnd(view: PeriodView, key: string, today: string): { to: string; partial: boolean } {
  const previous = periodRange(view, shiftPeriod(view, key, -1));
  if (view === 'range') {
    const { from, to } = periodRange(view, key);
    return today >= from && today < to ? { to: addDays(previous.from, daysBetween(from, today)), partial: true } : { to: previous.to, partial: false };
  }
  if (periodOf(view, today) !== key || today === periodRange(view, key).to) return { to: previous.to, partial: false };
  const sameDay = previous.from.slice(0, view === 'month' ? 7 : 4) + today.slice(view === 'month' ? 7 : 4);
  return { to: sameDay < previous.to ? sameDay : previous.to, partial: true };
}

export function mondayOf(date: string): string {
  return addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
}

/** The days in the grid of squares: the whole year, or the 13 weeks that end with the month (or with this week). A long range gets more weeks, up to a year. */
export function dayGridRange(view: PeriodView, key: string, today: string): { from: string; to: string } {
  const { from, to } = periodRange(view, key);
  if (view === 'year') return { from, to };
  const monday = mondayOf(today >= from && today < to ? today : to);
  const quarter = addDays(monday, -84);
  if (view === 'month' || from >= quarter) return { from: quarter, to: addDays(monday, 6) };
  const year = addDays(monday, -52 * 7);
  return { from: from > year ? from : year, to: addDays(monday, 6) };
}
