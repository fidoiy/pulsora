/**
 * Currencies the app knows. `decimals` is how many decimal places people really use:
 * amounts are stored as whole numbers of that unit (1250000 UZS -> 1250000, 12.50 USD -> 1250).
 * To add a currency, add a line here; the currency picker in Settings appears by itself.
 */
export const CURRENCIES: Record<string, { decimals: number }> = {
  UZS: { decimals: 0 },
};

export const DEFAULT_CURRENCY = 'UZS';

/** One trillion of the smallest unit: thousands of such records still add up exactly. */
export const MAX_AMOUNT = 1_000_000_000_000;

export const currencyDecimals = (currency: string) => CURRENCIES[currency]?.decimals ?? 2;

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
