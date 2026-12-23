import { CATEGORY_COLORS } from './categories';

/** Abstract shapes for an account. The names are stored in the database: to rename one, add a migration. */
export const AVATAR_SHAPES = [
  'flower', 'clover', 'sparkle', 'burst', 'rings', 'arches', 'halves', 'bowls', 'petals', 'asterisk', 'pills', 'dots', 'diamonds', 'orbit',
  'duo', 'trio', 'waves', 'stripes', 'drop', 'peaks', 'hexagon', 'tiles', 'fan', 'loop', 'cutout', 'bloom',
] as const;

export type AvatarShape = (typeof AVATAR_SHAPES)[number];

/** "flower:coral" as its two parts; null for an empty or unknown value, and then the first letter of the name is shown. */
export function parseAvatar(value: unknown): { shape: AvatarShape; color: string } | null {
  if (typeof value !== 'string') return null;
  const [shape, color, more] = value.split(':');
  if (more !== undefined || !(AVATAR_SHAPES as readonly unknown[]).includes(shape) || !(CATEGORY_COLORS as readonly unknown[]).includes(color)) return null;
  return { shape: shape as AvatarShape, color: color! };
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/** A random picture, never the same as the one given and never grey. */
export function randomAvatar(except = ''): string {
  const [shape, color] = except.split(':');
  return `${pick(AVATAR_SHAPES.filter((name) => name !== shape))}:${pick(CATEGORY_COLORS.filter((name) => name !== color && name !== 'slate'))}`;
}
