import { groupAmountInput } from '../../shared/money';

/**
 * The calculator inside the field of a sum. What is counted is a plain text such as "320000/4+5000".
 * It counts as on paper: first × and ÷, then + and −. A percent added or taken away is one of what stands before it: 200000+10% is 220000.
 */
const SIGNS: Record<string, string> = { '+': '+', '-': '−', '*': '×', '/': '÷' };
/** Long enough to add up a dozen receipts */
const LONGEST = 80;
const DIGITS = 13;

export const isSign = (key: string) => Object.hasOwn(SIGNS, key);
export const isSum = (text: string) => /\d%?[+\-*/]|%/.test(text);

/** The text after one more key: a digit, "000", a point, a percent, a sign, "back" or "clear". A key that makes no sense changes nothing. */
export function press(text: string, key: string, decimals: number): string {
  if (key === 'back') return text.slice(0, -1);
  if (key === 'clear') return '';
  if (key === '000') return ['0', '0', '0'].reduce((now, zero) => press(now, zero, decimals), text);
  if (text.length >= LONGEST) return text;
  if (isSign(key)) {
    if (!text) return text;
    // A second sign takes the place of the first.
    return (/[+\-*/.]$/.test(text) ? text.slice(0, -1) : text) + key;
  }
  if (key === '%') return /\d$/.test(text) ? `${text}%` : text;
  // After a percent only a sign can follow.
  if (text.endsWith('%')) return text;
  const number = /[\d.]*$/.exec(text)![0];
  if (key === '.') return !decimals || number.includes('.') ? text : `${text}${number ? '' : '0'}.`;
  if (!/^\d$/.test(key)) return text;
  const [whole = '', fraction] = number.split('.');
  if (fraction === undefined ? whole.length >= DIGITS : fraction.length >= decimals) return text;
  return number === '0' ? text.slice(0, -1) + key : text + key;
}

/** What it comes to, or null: nothing typed, a division by zero, or nothing left. A sign at the end waits for its number. */
export function count(text: string, decimals: number): number | null {
  const parts = text.replace(/[+\-*/]$/, '').match(/[\d.]+%?|[+\-*/]/g);
  if (!parts) return null;
  const valueOf = (part: string) => (part.endsWith('%') ? parseFloat(part) / 100 : Number(part));
  const total = (terms: number[]) => terms.reduce((all, term) => all + term, 0);
  const terms = [valueOf(parts[0]!)];
  for (let i = 1; i < parts.length; i += 2) {
    const [sign, part, after] = [parts[i], parts[i + 1]!, parts[i + 2]];
    const value = valueOf(part);
    if (sign === '*') terms.push(terms.pop()! * value);
    else if (sign === '/') terms.push(terms.pop()! / value);
    else {
      const share = part.endsWith('%') && after !== '*' && after !== '/' ? total(terms) * value : value;
      terms.push(sign === '-' ? -share : share);
    }
  }
  const unit = 10 ** decimals;
  // Fractions of a computer, 0.1 + 0.2, are gone once the sum is whole in its smallest unit.
  const sum = Math.round(Number((total(terms) * unit).toPrecision(15)));
  return Number.isSafeInteger(sum) && sum > 0 && sum < 10 ** (DIGITS + decimals) ? sum / unit : null;
}

/** The result as the field of a sum writes it */
export function resultOf(text: string, decimals: number): string {
  if (!isSum(text)) return groupAmountInput(text, decimals);
  const sum = count(text, decimals);
  return sum === null ? '' : groupAmountInput(sum.toFixed(decimals).replace(/\.0+$/, ''), decimals);
}

/** "320000/4" as "320,000 ÷ 4" */
export const written = (text: string, decimals: number) =>
  text.replace(/[\d.]+|[+\-*/]/g, (part) => (isSign(part) ? ` ${SIGNS[part]} ` : groupAmountInput(part, decimals))).trim();
