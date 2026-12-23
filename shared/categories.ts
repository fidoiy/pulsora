import type { TransactionType } from './types';

export const CATEGORY_COLORS = ['coral', 'amber', 'lime', 'green', 'teal', 'sky', 'blue', 'violet', 'pink', 'slate'] as const;

export const CATEGORY_ICONS = [
  'utensils', 'coffee', 'basket', 'bag', 'shirt', 'car', 'bus', 'fuel', 'plane', 'home',
  'bolt', 'phone', 'wifi', 'heart', 'pill', 'dumbbell', 'book', 'gamepad', 'film', 'music',
  'gift', 'baby', 'paw', 'wrench', 'briefcase', 'laptop', 'store', 'coins', 'bank', 'chart',
  'receipt', 'users', 'dots',
] as const;

export interface DefaultCategory {
  type: TransactionType;
  slug: string;
  icon: (typeof CATEGORY_ICONS)[number];
  color: (typeof CATEGORY_COLORS)[number];
}

/** Every new account starts with these. Names live in the translation files under `categories`. */
export const DEFAULT_CATEGORIES = [
  { type: 'expense', slug: 'food', icon: 'basket', color: 'coral' },
  { type: 'expense', slug: 'cafe', icon: 'coffee', color: 'amber' },
  { type: 'expense', slug: 'transport', icon: 'bus', color: 'sky' },
  { type: 'expense', slug: 'home', icon: 'home', color: 'teal' },
  { type: 'expense', slug: 'bills', icon: 'bolt', color: 'violet' },
  { type: 'expense', slug: 'shopping', icon: 'bag', color: 'pink' },
  { type: 'expense', slug: 'health', icon: 'heart', color: 'green' },
  { type: 'expense', slug: 'education', icon: 'book', color: 'blue' },
  { type: 'expense', slug: 'fun', icon: 'film', color: 'lime' },
  { type: 'expense', slug: 'otherExpense', icon: 'dots', color: 'slate' },
  { type: 'income', slug: 'salary', icon: 'briefcase', color: 'blue' },
  { type: 'income', slug: 'freelance', icon: 'laptop', color: 'violet' },
  { type: 'income', slug: 'business', icon: 'store', color: 'teal' },
  { type: 'income', slug: 'gifts', icon: 'gift', color: 'pink' },
  { type: 'income', slug: 'investments', icon: 'chart', color: 'green' },
  { type: 'income', slug: 'otherIncome', icon: 'dots', color: 'slate' },
] as const satisfies readonly DefaultCategory[];
