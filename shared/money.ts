/**
 * Currencies the app knows. `decimals` is how many decimal places can be typed:
 * amounts are stored as whole numbers of that unit (12.50 UZS -> 1250).
 * `sign` stands before the balance; a currency without a sign of its own has a `word`, which also follows every other sum. `en` and `ru` are that word in English and Russian, where it differs.
 * Changing the decimals for a currency in use needs a migration, see migrations/0002_uzs_decimals.sql.
 * To add a currency, add a line here; its name comes from the browser, its rate from worker/rates.ts.
 */
export const CURRENCIES: Record<string, { decimals: number; sign?: string; word?: string; en?: string; ru?: string }> = {
  UZS: { decimals: 2, word: 'so‘m', en: 'sum', ru: 'сум' },
  USD: { decimals: 2, sign: '$' },
  EUR: { decimals: 2, sign: '€' },
  RUB: { decimals: 2, sign: '₽' },
  KZT: { decimals: 2, sign: '₸' },
  KGS: { decimals: 2, word: 'som', ru: 'сом' },
  TRY: { decimals: 2, sign: '₺' },
  GBP: { decimals: 2, sign: '£' },
  CNY: { decimals: 2, sign: '¥' },
  AED: { decimals: 2, word: 'AED' },
};

export const DEFAULT_CURRENCY = 'UZS';

/** One trillion UZS, in the smallest unit: dozens of such records still add up exactly. */
export const MAX_AMOUNT = 100_000_000_000_000;

/** What is written after a sum: "so‘m" ("sum" in English, "сум" in Russian), or the code of the currency. */
export const currencyWord = (currency: string, locale: string) => (locale !== 'uz' && CURRENCIES[currency]?.[locale as 'en' | 'ru']) || (CURRENCIES[currency]?.word ?? currency);
export const currencyDecimals = (currency: string) => CURRENCIES[currency]?.decimals ?? 2;

/** Multiply a stored amount in `from` by this to get the stored amount in `to`. */
export const conversionFactor = (uzs: Record<string, number>, from: string, to: string) =>
  (uzs[from]! / uzs[to]!) * 10 ** (currencyDecimals(to) - currencyDecimals(from));

/** A converted sum, always in whole units. A record is never nothing, so it asks for at least one. */
export const convert = (amount: number, factor: number, least = -Infinity) => Math.max(Math.round(amount * factor), least);

/** Turns what a person typed ("1 250 000", "1,250,000", "12.5") into a stored amount, or null. */
export function parseAmount(text: string, decimals: number): number | null {
  const compact = text.replace(/[\s\u00a0\u202f,]/g, '');
  const match = /^(\d+)(?:\.(\d*))?$/.exec(compact);
  if (!match) return null;
  const fraction = match[2] ?? '';
  if (fraction.length > decimals) return null;
  const value = Number(match[1] + fraction.padEnd(decimals, '0'));
  return Number.isSafeInteger(value) ? value : null;
}

/**
 * Many keyboards have a comma where the decimal point should be. A comma just typed, or one that ends
 * a pasted "1 250,50", becomes a point; the commas that group thousands stay as they are.
 */
export function commaToPoint(text: string, caret: number, previous: string): string {
  const added = text.length - previous.length;
  if (added === 1 && text[caret - 1] === ',') return `${text.slice(0, caret - 1)}.${text.slice(caret)}`;
  return added > 1 && !text.includes('.') ? text.replace(/,(\d{1,2})$/, '.$1') : text;
}

/** Groups digits while typing: "1250000" -> "1,250,000". Drops everything that is not a number. */
export function groupAmountInput(text: string, decimals: number): string {
  const clean = text.replace(decimals ? /[^\d.]/g : /\D/g, '');
  const [whole = '', ...rest] = clean.split('.');
  const digits = whole.replace(/^0+(?=\d)/, '').slice(0, 13);
  const grouped = digits.replace(/\B(?=(\d{3})+$)/g, ',');
  return decimals && rest.length ? `${grouped || '0'}.${rest.join('').slice(0, decimals)}` : grouped;
}

/** The editable text for a stored amount. */
export function amountToInput(amount: number, decimals: number): string {
  const digits = String(amount).padStart(decimals + 1, '0');
  const whole = decimals ? digits.slice(0, -decimals) : digits;
  const fraction = decimals ? digits.slice(-decimals) : '';
  return groupAmountInput(Number(fraction) ? `${whole}.${fraction}` : whole, decimals);
}
