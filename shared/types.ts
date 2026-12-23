export type TransactionType = 'income' | 'expense';
/** Periods that follow the calendar */
export type CalendarView = 'month' | 'year';
/** 'range' is any stretch of days picked by hand */
export type PeriodView = CalendarView | 'range';

export interface User {
  id: string;
  email: string;
  name: string;
  /** "icon:color", or empty for the first letter of the name */
  avatar: string;
  currency: string;
  locale: string;
  /** 1 once there is a code for a forgotten password */
  recovery: 0 | 1;
}

export interface Rates {
  /** What one unit of each currency costs in UZS */
  uzs: Record<string, number>;
  /** The day these rates were set for */
  date: string;
}

export interface Category {
  id: string;
  type: TransactionType;
  slug: string | null;
  name: string;
  icon: string;
  color: string;
  count: number;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  currency: string;
  categoryId: string | null;
  note: string;
  date: string;
}

export interface TransactionPage {
  items: Transaction[];
  nextCursor: string | null;
  /** Totals for the whole filter, not just this page. Sent with the first page only. */
  total: { count: number; amount: number } | null;
}

export interface Totals {
  income: number;
  expense: number;
}

/** One day of a month (1-31) or of a range (from 1), or one month of a year (1-12). Empty slots are omitted. */
export interface SeriesPoint extends Totals {
  slot: number;
}

export interface Summary {
  view: PeriodView;
  period: string;
  allTime: Totals;
  /** The date of the first record, if there is one */
  since: string | null;
  current: Totals;
  /** The period before. While the current one is still running, only up to the same day. */
  previous: Totals;
  previousIsPartial: boolean;
  series: SeriesPoint[];
  previousSeries: SeriesPoint[];
  categories: { categoryId: string | null; type: TransactionType; amount: number }[];
  /** Expenses day by day, for the grid of squares. Days without expenses are left out. */
  days: { date: string; amount: number }[];
}
