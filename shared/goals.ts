import { CATEGORY_COLORS, CATEGORY_ICONS, type Need } from './categories';

export type GoalIcon = (typeof CATEGORY_ICONS)[number];

/** Goals most people have, offered with one press: the large ones first, money for a rainy day last. Their names live in the translation files under `goals`. */
export const GOAL_PRESETS = {
  home: 'teal', car: 'blue', wrench: 'coral', gem: 'pink', plane: 'sky', laptop: 'green', book: 'violet', bank: 'amber',
} as const satisfies Partial<Record<GoalIcon, (typeof CATEGORY_COLORS)[number]>>;
export type GoalPreset = keyof typeof GOAL_PRESETS;

/** The pictures offered for a goal with a name of its own, the usual one first */
export const GOAL_ICONS = [
  'coins', 'phone', 'gift', 'heart', 'users', 'baby', 'paw', 'shirt', 'bag', 'gamepad', 'music', 'dumbbell', 'film', 'store', 'briefcase', 'chart', 'home', 'car', 'wrench', 'gem', 'plane', 'laptop', 'book', 'bank',
] as const satisfies readonly GoalIcon[];

/** The same for a category of one's own that gets a limit: what money goes on */
export const LIMIT_ICONS = [
  'gift', 'utensils', 'coffee', 'fuel', 'car', 'plane', 'phone', 'wifi', 'pill', 'users', 'baby', 'paw', 'shirt', 'gamepad', 'music', 'dumbbell', 'film', 'book', 'laptop', 'wrench', 'gem', 'store', 'briefcase', 'receipt',
] as const satisfies readonly GoalIcon[];

/** The window of a new limit always offers this many categories, and one's own after them: three rows of three. */
export const LIMIT_CHOICES = 8;
/** When fewer categories are left without a limit, these fill the places. One is made only when its limit is saved. */
export const LIMIT_IDEAS = { fuel: 'need', phone: 'need', shirt: 'want', gift: 'want', dumbbell: 'want', baby: 'need', gem: 'want', plane: 'want' } as const satisfies Partial<Record<GoalIcon, Need>>;
export type LimitIdea = keyof typeof LIMIT_IDEAS;

/** How far a goal is, by whole percents. It is a hundred only when all of it is there. */
export const shareOf = ({ saved, target }: { saved: number; target: number }) => Math.floor((saved * 100) / target) / 100;

export const isGoalIcon = (value: unknown): value is GoalIcon => (CATEGORY_ICONS as readonly unknown[]).includes(value);

/** Every picture always has the same colour, so nobody has to pick one. The last colour, grey, is left out. */
export const goalColor = (icon: GoalIcon) => (icon === 'coins' ? 'lime' : GOAL_PRESETS[icon as GoalPreset] ?? CATEGORY_COLORS[CATEGORY_ICONS.indexOf(icon) % (CATEGORY_COLORS.length - 1)]!);
