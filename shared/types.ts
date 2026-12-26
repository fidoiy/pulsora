import type { Need } from './categories';
import type { GoalIcon } from './goals';
import type { Every } from './repeats';
import type { WalletId, WalletKind } from './wallets';

export type TransactionType = 'income' | 'expense';
/** Periods that follow the calendar */
export type CalendarView = 'month' | 'year';
/** 'range' is any stretch of days picked by hand */
export type PeriodView = CalendarView | 'range';

export interface User {
  id: string;
  email: string;
  /** The first name */
  name: string;
  /** May be empty */
  lastName: string;
  /** The version of the photo, which is also its address (`/api/photos/…`), or empty */
  photo: string;
  currency: string;
  locale: string;
  /** 1 for the owner of the service, who may open the monitoring page */
  admin: 0 | 1;
  /** Whether the email was confirmed with a code */
  verified: 0 | 1;
  /** 1 for a new account until its email is confirmed: nothing else opens before that */
  locked: 0 | 1;
  /** 1 for an account made with Google that has no password. A copy kept on a device from before does not say */
  noPassword?: 0 | 1;
}

/** The monitoring page: totals, the state of the service and who uses it. Never single records. */
export interface AdminReport {
  /** Active: how many used the app in the last 24 hours, 7 days and 30 days */
  people: { total: number; newWeek: number; active: { day: number; week: number; month: number } };
  /** One page of people, the most recently active first unless sorted otherwise. `first` is how many come before it. Balances are in dollars, or in the person's own currency when there are no rates. */
  first: number;
  /** How many people match the search and the filters */
  found: number;
  list: (Pick<User, 'id' | 'name' | 'lastName' | 'email' | 'photo' | 'currency' | 'verified'> & { balance: number; joinedAt: number; seenAt: number; /** On how many devices this person is signed in and used the app in the last 7 days */ devices: number })[];
  records: { total: number; today: number };
  currencies: { currency: string; people: number }[];
  /** All such devices together */
  sessions: number;
  /** Sign-ins and sign-ups held back right now after too many attempts */
  blocked: number;
  database: { bytes: number; ms: number };
  /** The day of the exchange rates in use, or null if there are none */
  ratesDate: string | null;
  errors: { day: number; week: number; latest: { id: number; at: number; place: string; message: string }[] };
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
  /** Null for income, and for expenses not sorted yet */
  need: Need | null;
  count: number;
  /** How much it may take in a month, in the currency of the person; null: as much as it does */
  limit: number | null;
  /** Made only for a limit that is not there any more; see `isOffered` in shared/categories.ts */
  leftOver?: boolean;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  currency: string;
  categoryId: string | null;
  note: string;
  date: string;
  wallet: WalletId;
  /** The sum in the currency of the card, when the card has one of its own */
  walletAmount: number | null;
  /** Chosen by hand for this expense; null follows its category */
  need: Need | null;
  /** With whom, when it is a debt; empty when not said */
  person: string;
  /** The day a debt is to be given back */
  due: string | null;
  /** The version of this record: a random id that comes with every change */
  rev: string;
}

/** A record that comes again. It is offered on its day, and written only when the person confirms. */
export interface Repeat extends Pick<Transaction, 'id' | 'type' | 'amount' | 'currency' | 'categoryId' | 'note' | 'wallet' | 'need'> {
  every: Every;
  /** The day of the month it belongs to, also when `next` is in a shorter month */
  day: number;
  next: string;
}

/** What a person saves for. `saved` only marks how much is put aside: the money stays in the wallets. */
export interface Goal {
  id: string;
  name: string;
  icon: GoalIcon;
  target: number;
  saved: number;
  currency: string;
  /** Its version, as of a record */
  rev: string;
}

/** What is written down again and again. `amount` is in the currency of its wallet. */
export type Frequent = Pick<Transaction, 'type' | 'amount' | 'categoryId' | 'note' | 'wallet' | 'need'>;

/** One end of a transfer, in the currency of its wallet. The wallet is null once its card was removed. */
export interface TransferSide {
  wallet: WalletId | null;
  amount: number;
  currency: string;
}

/** Money moved between two wallets of the person: neither income nor an expense */
export interface Transfer {
  id: string;
  type: 'transfer';
  /** What left, in the currency of the person */
  amount: number;
  currency: string;
  note: string;
  date: string;
  from: TransferSide;
  to: TransferSide;
  rev: string;
}

/** Cash or a card. Cash always comes first. */
export interface Wallet {
  id: WalletId;
  kind: WalletKind;
  /** Given by the person; empty means the name of the kind */
  name: string;
  /** In the currency of the person; may be below zero */
  balance: number;
  /** The currency it counts in: of its own, or that of the person */
  currency: string;
  /** The balance in that currency */
  own: number;
  /** Multiply `own` by this to get `balance` */
  rate: number;
  /** How many records it has */
  count: number;
  /** When its latest record was added, or 0 */
  usedAt: number;
  /** The last day money came in: the one chosen by hand, or a later one of income added since; null when neither is known */
  date: string | null;
}

export interface TransactionPage {
  /** Transfers are among them only when asked for */
  items: (Transaction | Transfer)[];
  nextCursor: string | null;
  /** Totals for the whole filter, not just this page. Sent with the first page only. */
  total: { count: number; amount: number } | null;
  /** The same total, split between cash and cards, the largest first */
  wallets: { id: WalletId; amount: number }[] | null;
}

type Kept<T> = T & { createdAt: number };

/** Everything of one person, kept on their device so the app works without the internet (src/lib/copy.ts) */
export interface Copy {
  user: User;
  /** In the currency of the person, the latest first */
  records: Kept<Transaction>[];
  transfers: Kept<Transfer>[];
  categories: Category[];
  wallets: Wallet[];
  /** The days chosen by hand for money that came in, and when they were chosen: only later income moves them */
  dates: { id: string; date: string | null; setAt: number }[];
  rates: Rates | null;
  /** Missing in a copy made before there were any */
  repeats?: Repeat[];
  goals?: Goal[];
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
  /** What came after this period, so the balance at its end can be counted back from the one of now */
  after: Totals;
  /** The period before. While the current one is still running, only up to the same day. */
  previous: Totals;
  previousIsPartial: boolean;
  series: SeriesPoint[];
  previousSeries: SeriesPoint[];
  categories: { categoryId: string | null; type: TransactionType; amount: number }[];
  /** Expenses by how much they are needed; null is not sorted */
  needs: { need: Need | null; amount: number }[];
  /** Expenses day by day, for the grid of squares. Days without expenses are left out. */
  days: { date: string; amount: number }[];
}
