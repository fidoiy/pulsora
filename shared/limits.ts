import type { Category, Summary } from './types';

/** From this share on a limit is close: its bar changes colour, and in the evening a notification speaks of it. */
export const NEARLY = 0.8;

export interface Limit { category: Category; spent: number; limit: number; share: number }

/** The limits of a month, the fullest first */
export function limitsOf(categories: Category[], month: Pick<Summary, 'categories'>): Limit[] {
  const spent = new Map(month.categories.filter(({ type }) => type === 'expense').map(({ categoryId, amount }) => [categoryId, amount]));
  return categories.flatMap((category) => (category.limit ? [{ category, limit: category.limit, spent: spent.get(category.id) ?? 0, share: (spent.get(category.id) ?? 0) / category.limit }] : []))
    .sort((a, b) => b.share - a.share);
}

/** What a device has to hear about. `told` is what it has heard already, this month or before; null when there is nothing new. */
export function newsOfLimits(limits: Limit[], month: string, told: string): { limits: Limit[]; told: string } | null {
  const before = told.startsWith(`${month} `) ? told.slice(month.length + 1).split(' ') : [];
  const close = limits.filter(({ share }) => share >= NEARLY);
  const now = close.map(({ category, spent, limit }) => `${category.id}:${spent > limit ? 'over' : 'near'}`);
  // Over the limit is told even when "close" was; back from over to close is no news.
  const fresh = close.filter((_, index) => !before.includes(now[index]!) && !before.includes(now[index]!.replace(/near$/, 'over')));
  return fresh.length ? { limits: fresh, told: `${month} ${[...new Set([...before, ...now])].join(' ')}` } : null;
}
