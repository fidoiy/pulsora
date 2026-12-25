import { CATEGORY_COLORS, CATEGORY_ICONS, NEEDS, type Need } from './categories';
import { isDate } from './dates';
import { isGoalIcon, type GoalIcon } from './goals';
import { MAX_AMOUNT } from './money';
import type { TransactionType } from './types';
import { modernUzbek } from './uzbek';
import { isWallet, type WalletId } from './wallets';

/**
 * Rules used by both the forms and the server. They return an error code, never a sentence:
 * the sentences live in the translation files under `errors`.
 */
export const LIMITS = { name: 60, email: 254, password: 8, passwordMax: 200, category: 40, wallet: 24, note: 200 } as const;

export const normalizeEmail = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() : '');

export const checkEmail = (email: string) =>
  email.length <= LIMITS.email && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email) ? null : 'invalid_email';

/** People on one page of the admin panel */
export const PEOPLE_PAGE = 15;

export const checkName = (name: string) => (!name ? 'name_required' : name.length > LIMITS.name ? 'too_long' : null);

export const checkLastName = (name: string) => (name.length > LIMITS.name ? 'too_long' : null);

export const fullName = ({ name, lastName }: { name: string; lastName: string }) => `${name} ${lastName}`.trim();

/** English letters, numbers and the symbols of an English keyboard: these can be typed on any device. */
export const isLatin = (text: string) => /^[ -~]*$/.test(text);

/** Begun, but not long enough yet */
export const isShort = (password: string) => password.length > 0 && password.length < LIMITS.password;

/** Only for a new password. An older one with other letters still signs in. */
export const checkPassword = (password: string) =>
  !isLatin(password) ? 'password_latin' : password.length < LIMITS.password ? 'password_short' : password.length > LIMITS.passwordMax ? 'too_long' : null;

export const isType = (value: unknown): value is TransactionType => value === 'income' || value === 'expense';

export const text = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string; field: string };

export interface TransactionInput {
  type: TransactionType;
  amount: number;
  categoryId: string | null;
  note: string;
  date: string;
  /** Left out by a page opened before wallets existed: a new record is then cash, an old one stays where it is */
  wallet: WalletId | null;
  /** Left out: a new expense follows its category, an old one stays as it is */
  need: Need | null;
  /** With whom a debt is. Left out by a page opened before there were names: an old record then keeps its name and its day */
  person: string | null;
  /** The day a debt is to be given back */
  due: string | null;
}

/** `latest` is the last date allowed: records describe money that has already moved. */
export function checkTransaction(body: Record<string, unknown>, latest: string): Checked<TransactionInput> {
  const fail = (field: string, error: string) => ({ ok: false, field, error }) as const;
  const { type, amount, date } = body;
  if (!isType(type)) return fail('type', 'invalid_request');
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) return fail('amount', 'amount_required');
  if (amount > MAX_AMOUNT) return fail('amount', 'amount_too_big');
  if (!isDate(date)) return fail('date', 'invalid_date');
  if (date > latest) return fail('date', 'date_in_future');
  const note = text(body.note);
  if (note.length > LIMITS.note) return fail('note', 'too_long');
  if (body.wallet !== undefined && !isWallet(body.wallet)) return fail('wallet', 'wallet_not_found');
  const need = body.need ?? null;
  if (need !== null && !(NEEDS as readonly unknown[]).includes(need)) return fail('need', 'invalid_request');
  const person = body.person === undefined || body.person === null ? null : modernUzbek({ name: text(body.person), lastName: '' }).name;
  if (person && person.length > LIMITS.name) return fail('person', 'too_long');
  const due = body.due || null;
  if (due !== null && !isDate(due)) return fail('due', 'invalid_date');
  const categoryId = typeof body.categoryId === 'string' && body.categoryId ? body.categoryId : null;
  return { ok: true, value: { type, amount, date, note, categoryId, wallet: body.wallet ?? null, need: type === 'expense' ? need as Need | null : null, person, due } };
}

export interface TransferInput {
  from: WalletId;
  to: WalletId;
  amount: number;
  /** What arrived, needed only when the two wallets count in different currencies */
  received: number | null;
  note: string;
  date: string;
}

export function checkTransfer(body: Record<string, unknown>, latest: string): Checked<TransferInput> {
  const fail = (field: string, error: string) => ({ ok: false, field, error }) as const;
  const { from, to, amount, date } = body;
  const received = body.received ?? null;
  if (!isWallet(from)) return fail('from', 'wallet_not_found');
  if (!isWallet(to)) return fail('to', 'wallet_not_found');
  if (from === to) return fail('to', 'invalid_request');
  for (const [field, sum] of [['amount', amount], ['received', received]] as const) {
    if (field === 'received' && sum === null) continue;
    if (typeof sum !== 'number' || !Number.isSafeInteger(sum) || sum <= 0) return fail(field, 'amount_required');
    if (sum > MAX_AMOUNT) return fail(field, 'amount_too_big');
  }
  if (!isDate(date)) return fail('date', 'invalid_date');
  if (date > latest) return fail('date', 'date_in_future');
  const note = text(body.note);
  if (note.length > LIMITS.note) return fail('note', 'too_long');
  return { ok: true, value: { from, to, amount: amount as number, received: received as number | null, note, date } };
}

export interface CategoryInput {
  name: string;
  icon: string;
  color: string;
  /** Left out by a page opened before there were any */
  need: Need | null;
  /** For one month; null takes it away, and one left out stays as it was */
  limit: number | null | undefined;
}

export function checkCategory(body: Record<string, unknown>): Checked<CategoryInput> {
  const name = text(body.name);
  if (!name) return { ok: false, field: 'name', error: 'category_name_required' };
  if (name.length > LIMITS.category) return { ok: false, field: 'name', error: 'too_long' };
  const { icon, color } = body;
  if (!(CATEGORY_ICONS as readonly unknown[]).includes(icon)) return { ok: false, field: 'icon', error: 'invalid_request' };
  if (!(CATEGORY_COLORS as readonly unknown[]).includes(color)) return { ok: false, field: 'color', error: 'invalid_request' };
  const need = body.need ?? null;
  if (need !== null && !(NEEDS as readonly unknown[]).includes(need)) return { ok: false, field: 'need', error: 'invalid_request' };
  const { limit } = body;
  if (limit !== undefined && limit !== null) {
    if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit <= 0) return { ok: false, field: 'limit', error: 'amount_required' };
    if (limit > MAX_AMOUNT) return { ok: false, field: 'limit', error: 'amount_too_big' };
  }
  return { ok: true, value: { name, icon: icon as string, color: color as string, need: need as Need | null, limit } };
}

export interface GoalInput {
  name: string;
  icon: GoalIcon;
  target: number;
  saved: number;
}

export function checkGoal(body: Record<string, unknown>): Checked<GoalInput> {
  const fail = (field: string, error: string) => ({ ok: false, field, error }) as const;
  const name = text(body.name);
  if (!name) return fail('name', 'category_name_required');
  if (name.length > LIMITS.category) return fail('name', 'too_long');
  const { icon, target, saved } = body;
  if (!isGoalIcon(icon)) return fail('icon', 'invalid_request');
  if (typeof target !== 'number' || !Number.isSafeInteger(target) || target <= 0) return fail('target', 'amount_required');
  if (target > MAX_AMOUNT) return fail('target', 'amount_too_big');
  if (typeof saved !== 'number' || !Number.isSafeInteger(saved)) return fail('saved', 'invalid_request');
  if (saved < 0) return fail('saved', 'goal_too_little');
  if (saved > MAX_AMOUNT) return fail('saved', 'amount_too_big');
  return { ok: true, value: { name, icon, target, saved } };
}

/** The browser makes a photo much smaller than this (src/lib/photo.ts). */
export const PHOTO_BYTES = 90_000;
