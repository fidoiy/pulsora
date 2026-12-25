import type { Category, TransactionType } from './types';

export const CATEGORY_COLORS = ['coral', 'amber', 'lime', 'green', 'teal', 'sky', 'blue', 'violet', 'pink', 'slate'] as const;

export const CATEGORY_ICONS = [
  'utensils', 'coffee', 'basket', 'bag', 'shirt', 'car', 'bus', 'fuel', 'plane', 'home',
  'bolt', 'phone', 'wifi', 'heart', 'pill', 'dumbbell', 'book', 'gamepad', 'film', 'music',
  'gift', 'baby', 'paw', 'wrench', 'briefcase', 'laptop', 'store', 'coins', 'bank', 'chart',
  'receipt', 'users', 'handshake', 'handcoins', 'gem', 'dots',
] as const;

/** How much an expense is needed. Every category of expenses belongs to one; income has none. */
export const NEEDS = ['must', 'need', 'want'] as const;
export type Need = (typeof NEEDS)[number];

export interface DefaultCategory {
  type: TransactionType;
  slug: string;
  icon: (typeof CATEGORY_ICONS)[number];
  color: (typeof CATEGORY_COLORS)[number];
  need?: Need;
}

/** Whether a new record may go to it: one made only for a limit goes away together with the limit, and its records stay. */
export const isOffered = ({ leftOver }: Pick<Category, 'leftOver'>) => !leftOver;

/** The two kinds of debt on each side. The form shows them as one category with a choice inside. */
export const DEBTS: Record<TransactionType, readonly string[]> = { income: ['debtIncome', 'debtReturned'], expense: ['debtExpense', 'debtLent'] };
/** A debt that begins (borrowed or lent) and one that is paid back, by me or to me. */
export const DEBT_STEP: Record<string, 'begun' | 'repaid'> = { debtIncome: 'begun', debtLent: 'begun', debtExpense: 'repaid', debtReturned: 'repaid' };

/** Every new account starts with these: nine choices on each side, with both kinds of debt as one and without "Other". Older accounts also have `education`. Names live in the translation files under `categories`. */
export const DEFAULT_CATEGORIES = [
  { type: 'expense', slug: 'food', icon: 'basket', color: 'coral', need: 'need' },
  { type: 'expense', slug: 'cafe', icon: 'coffee', color: 'amber', need: 'want' },
  { type: 'expense', slug: 'transport', icon: 'bus', color: 'sky', need: 'need' },
  { type: 'expense', slug: 'home', icon: 'home', color: 'teal', need: 'must' },
  { type: 'expense', slug: 'bills', icon: 'bolt', color: 'violet', need: 'must' },
  { type: 'expense', slug: 'shopping', icon: 'bag', color: 'pink', need: 'want' },
  { type: 'expense', slug: 'health', icon: 'heart', color: 'green', need: 'must' },
  { type: 'expense', slug: 'fun', icon: 'film', color: 'lime', need: 'want' },
  { type: 'expense', slug: 'debtExpense', icon: 'handshake', color: 'teal', need: 'must' },
  { type: 'expense', slug: 'debtLent', icon: 'handcoins', color: 'amber', need: 'want' },
  { type: 'expense', slug: 'otherExpense', icon: 'dots', color: 'slate', need: 'want' },
  { type: 'income', slug: 'salary', icon: 'briefcase', color: 'blue' },
  { type: 'income', slug: 'freelance', icon: 'laptop', color: 'violet' },
  { type: 'income', slug: 'business', icon: 'store', color: 'teal' },
  { type: 'income', slug: 'gifts', icon: 'gift', color: 'pink' },
  { type: 'income', slug: 'investments', icon: 'chart', color: 'green' },
  { type: 'income', slug: 'rent', icon: 'home', color: 'sky' },
  { type: 'income', slug: 'sales', icon: 'bag', color: 'lime' },
  { type: 'income', slug: 'cashback', icon: 'coins', color: 'amber' },
  { type: 'income', slug: 'debtIncome', icon: 'handcoins', color: 'coral' },
  { type: 'income', slug: 'debtReturned', icon: 'handshake', color: 'lime' },
  { type: 'income', slug: 'otherIncome', icon: 'dots', color: 'slate' },
] as const satisfies readonly DefaultCategory[];
