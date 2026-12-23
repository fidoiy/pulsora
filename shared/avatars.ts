import { CATEGORY_COLORS } from './categories';

/** Pictures for an account, all about money. The names are stored in the database, so keep them when the drawings change. */
export const AVATAR_ICONS = [
  'wallet', 'coins', 'piggy', 'banknote', 'card', 'handcoins', 'coin', 'bank', 'vault', 'gem', 'chart', 'growth', 'bars', 'receipt',
  'calculator', 'percent', 'scale', 'target', 'briefcase', 'safe', 'key', 'trophy', 'sprout', 'rocket', 'store', 'bag',
] as const;

export type AvatarIcon = (typeof AVATAR_ICONS)[number];

/** "wallet:coral" as its two parts; null for an empty or unknown value, and then the first letter of the name is shown. */
export function parseAvatar(value: unknown): { icon: AvatarIcon; color: string } | null {
  if (typeof value !== 'string') return null;
  const [icon, color, more] = value.split(':');
  if (more !== undefined || !(AVATAR_ICONS as readonly unknown[]).includes(icon) || !(CATEGORY_COLORS as readonly unknown[]).includes(color)) return null;
  return { icon: icon as AvatarIcon, color: color! };
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/** A random picture, never the same as the one given and never grey. */
export function randomAvatar(except = ''): string {
  const [icon, color] = except.split(':');
  return `${pick(AVATAR_ICONS.filter((name) => name !== icon))}:${pick(CATEGORY_COLORS.filter((name) => name !== color && name !== 'slate'))}`;
}
