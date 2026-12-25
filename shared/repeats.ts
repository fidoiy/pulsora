import { addDays, daysInMonth, shiftPeriod } from './dates';

/** How often a record comes again */
export const EVERY = ['week', 'month', 'year'] as const;
export type Every = (typeof EVERY)[number];

export const isEvery = (value: unknown): value is Every => (EVERY as readonly unknown[]).includes(value);

/** The next day after `date`. `day` is the day of the month it belongs to: a shorter month takes its last day, the one after it the right one again. */
export function nextDate(every: Every, date: string, day: number): string {
  if (every === 'week') return addDays(date, 7);
  const month = shiftPeriod('month', date.slice(0, 7), every === 'month' ? 1 : 12);
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${month}-${String(Math.min(day, daysInMonth(y, m))).padStart(2, '0')}`;
}

/** The record made for one day of a repeat always has the same id, so confirming it twice, or on two devices, never makes two. */
export const recordIdOf = (repeatId: string, date: string) => repeatId.slice(0, -8) + date.replaceAll('-', '');
