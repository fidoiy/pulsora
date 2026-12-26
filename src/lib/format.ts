import { useMemo } from 'react';
import { currencyDecimals, currencyWord } from '../../shared/money';
import { addDays, periodRange, toDateString } from '../../shared/dates';
import type { PeriodView } from '../../shared/types';
import { useI18n } from '../i18n';
import { compactNumber, dateFormat, DIGITS, largeNumber, type DateFormat } from '../i18n/intl';
import { useSession } from './session';

export const today = () => toDateString(new Date());

const asDate = (date: string) => new Date(`${date}T12:00:00`);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function createFormat(locale: string, currency: string, words: { today: string; yesterday: string }) {
  const decimals = currencyDecimals(currency);
  const divisor = 10 ** decimals;
  const unit = currencyWord(currency, locale);
  const plain = new Intl.NumberFormat(DIGITS, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const whole = new Intl.NumberFormat(DIGITS, { maximumFractionDigits: 0 });
  const compact = compactNumber(locale);
  const large = largeNumber(locale);
  const percent = new Intl.NumberFormat(DIGITS, { style: 'percent', maximumFractionDigits: 0 });
  const month = dateFormat(locale, { month: 'long', year: 'numeric' });
  const monthBrief = dateFormat(locale, { month: 'short', year: 'numeric' });
  const monthName = dateFormat(locale, { month: 'long' });
  const shortMonth = dateFormat(locale, { month: 'short' });
  const dayMonth = dateFormat(locale, { day: 'numeric', month: 'long' });
  const shortDay = dateFormat(locale, { day: 'numeric', month: 'short' });
  const shortDate = dateFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const shortWeekday = dateFormat(locale, { weekday: 'short' });
  const full = dateFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' });

  const range = (key: string, style: DateFormat) => {
    const { from, to } = periodRange('range', key);
    return style.formatRange(asDate(from), asDate(to));
  };
  const number = (amount: number) => (amount % divisor ? plain : whole).format(amount / divisor).replace('-', '−');
  return {
    currency,
    /** "so‘m" or "USD", after a sum */
    unit,
    /** The same word for another currency */
    unitOf: (code: string) => currencyWord(code, locale),
    /** "1,250,000", or "1,250,000.50" when there is a fraction */
    number,
    /** Without the fraction, for averages; small ones keep it */
    rounded: (amount: number) => (amount && amount < 100 * divisor ? number(Math.round(amount)) : whole.format(amount / divisor)),
    /** "1,250,000 so‘m", with + or − when a sign is asked for */
    money: (amount: number, sign?: '+' | '−') => `${sign ?? ''}${number(amount)}\u00a0${unit}`,
    /** The same in another currency, such as that of a card */
    moneyIn: (amount: number, code: string) => `${number(amount)}\u00a0${currencyWord(code, locale)}`,
    /** "1.4K", "1.2M"; there is nothing to shorten below a thousand */
    compact: (amount: number) => (Math.abs(amount) < 1000 * divisor ? number(Math.round(amount)) : compact(amount / divisor)),
    /** "1.25" and "Mln", without a sign; nothing below a million */
    large: (amount: number) => large(amount / divisor),
    /** A sum of a list, short from a million on as the balance is: "32.75 Mln". Only another currency than that of the person is named. */
    brief: (amount: number, code = currency) => {
      const short = large(amount / divisor);
      return `${short ? `${short.number}\u00a0${short.word}` : number(amount)}${code === currency ? '' : `\u00a0${currencyWord(code, locale)}`}`;
    },
    percent: (share: number) => (share > 0 && share < 0.01 ? `<${percent.format(0.01)}` : percent.format(share)),
    /** "Today", "Yesterday", "3 December" or, for other years, "3 December 2025" */
    day: (date: string) => {
      const now = today();
      if (date === now) return words.today;
      if (date === addDays(now, -1)) return words.yesterday;
      return (date.slice(0, 4) === now.slice(0, 4) ? dayMonth : full).format(asDate(date));
    },
    /** The same where there is little room: "Today", "Dec 3", "Dec 3, 2025" */
    dayBrief: (date: string) => {
      const now = today();
      if (date === now) return words.today;
      if (date === addDays(now, -1)) return words.yesterday;
      return (date.slice(0, 4) === now.slice(0, 4) ? shortDay : shortDate).format(asDate(date));
    },
    /** "Dec 23" */
    shortDay: (date: string) => shortDay.format(asDate(date)),
    /** "Dec 23, 2026" */
    shortDate: (date: string) => shortDate.format(asDate(date)),
    fullDate: (date: string) => full.format(asDate(date)),
    period: (view: PeriodView, key: string) => (view === 'range' ? range(key, shortDate) : view === 'year' ? key : capitalize(month.format(asDate(`${key}-01`)))),
    /** "Dec 2026", where there is little room */
    monthBrief: (key: string) => capitalize(monthBrief.format(asDate(`${key}-01`))),
    /** A period inside a sentence: "November", or "December 2025" once the year differs. */
    periodShort: (view: PeriodView, key: string, reference: string) =>
      view === 'range' ? range(key, key.slice(0, 4) === reference.slice(-10, -6) ? shortDay : shortDate)
        : view === 'year' ? key : (key.slice(0, 4) === reference.slice(0, 4) ? monthName : month).format(asDate(`${key}-01`)),
    slot: (view: PeriodView, key: string, slot: number) =>
      view === 'range' ? dayMonth.format(asDate(addDays(periodRange(view, key).from, slot - 1))) : view === 'year'
        ? capitalize(monthName.format(asDate(`${key}-${String(slot).padStart(2, '0')}-01`)))
        : dayMonth.format(asDate(`${key}-${String(slot).padStart(2, '0')}`)),
    /** Day of the week, 0 is Monday */
    weekday: (index: number) => shortWeekday.format(asDate(`2024-01-0${index + 1}`)),
    monthShort: (date: string) => capitalize(shortMonth.format(asDate(date))),
    slotTick: (view: PeriodView, key: string, slot: number) =>
      view === 'range' ? shortDay.format(asDate(addDays(periodRange(view, key).from, slot - 1))) : view === 'year' ? shortMonth.format(asDate(`${key}-${String(slot).padStart(2, '0')}-01`)) : String(slot),
  };
}

export type Format = ReturnType<typeof createFormat>;

export function useFormat(): Format {
  const { locale, t } = useI18n();
  const { user } = useSession();
  const currency = user?.currency ?? 'UZS';
  return useMemo(
    () => createFormat(locale, currency, { today: t('common.today'), yesterday: t('common.yesterday') }),
    [locale, currency, t],
  );
}

/** 21:47, the same in every language */
export const clock = (at: Date) => [at.getHours(), at.getMinutes()].map((part) => String(part).padStart(2, '0')).join(':');
