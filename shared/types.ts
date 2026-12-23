export type TransactionType = 'income' | 'expense';
export type PeriodView = 'month' | 'year';

export interface User {
  id: string;
  email: string;
  name: string;
  currency: string;
  locale: string;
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

/** One day of a month (1-31) or one month of a year (1-12). Empty slots are omitted. */
export interface SeriesPoint extends Totals {
  slot: number;
}

export interface Summary {
  view: PeriodView;
  period: string;
  allTime: Totals;
  current: Totals;
  /** The period before. While the current one is still running, only up to the same day. */
  previous: Totals;
  previousIsPartial: boolean;
  series: SeriesPoint[];
  previousSeries: SeriesPoint[];
  categories: { categoryId: string | null; type: TransactionType; amount: number }[];
}
