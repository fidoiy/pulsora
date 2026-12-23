import { useMemo } from 'react';
import { currencyDecimals } from '../../shared/money';
import { addDays, toDateString } from '../../shared/dates';
import type { PeriodView } from '../../shared/types';
import { useI18n } from '../i18n';
import { useSession } from './session';

export const today = () => toDateString(new Date());

const asDate = (date: string) => new Date(`${date}T12:00:00`);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function createFormat(locale: string, currency: string, words: { today: string; yesterday: string }) {
  const decimals = currencyDecimals(currency);
  const divisor = 10 ** decimals;
  const plain = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const month = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });
  const monthName = new Intl.DateTimeFormat(locale, { month: 'long' });
  const shortMonth = new Intl.DateTimeFormat(locale, { month: 'short' });
  const dayMonth = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' });
  const full = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' });

  const number = (amount: number) => plain.format(amount / divisor).replace('-', '−');
  return {
    currency,
    /** "1,250,000" */
    number,
    /** "1,250,000 UZS", with + or − when a sign is asked for */
    money: (amount: number, sign?: '+' | '−') => `${sign ?? ''}${number(amount)}\u00a0${currency}`,
    compact: (amount: number) => compact.format(amount / divisor),
    percent: (share: number) => (share > 0 && share < 0.01 ? `<${percent.format(0.01)}` : percent.format(share)),
    /** "Today", "Yesterday", "3 December" or, for other years, "3 December 2025" */
    day: (date: string) => {
      const now = today();
      if (date === now) return words.today;
      if (date === addDays(now, -1)) return words.yesterday;
      return (date.slice(0, 4) === now.slice(0, 4) ? dayMonth : full).format(asDate(date));
    },
    fullDate: (date: string) => full.format(asDate(date)),
    period: (view: PeriodView, key: string) => (view === 'year' ? key : capitalize(month.format(asDate(`${key}-01`)))),
    /** A period inside a sentence: "November", or "December 2025" once the year differs. */
    periodShort: (view: PeriodView, key: string, reference: string) =>
      view === 'year' ? key : (key.slice(0, 4) === reference.slice(0, 4) ? monthName : month).format(asDate(`${key}-01`)),
    slot: (view: PeriodView, key: string, slot: number) =>
      view === 'year'
        ? capitalize(monthName.format(asDate(`${key}-${String(slot).padStart(2, '0')}-01`)))
        : dayMonth.format(asDate(`${key}-${String(slot).padStart(2, '0')}`)),
    /** "1 – 7 December" */
    days: (key: string, first: number, last: number) =>
      dayMonth.formatRange(asDate(`${key}-${String(first).padStart(2, '0')}`), asDate(`${key}-${String(last).padStart(2, '0')}`)),
    slotTick: (view: PeriodView, key: string, slot: number) =>
      view === 'year' ? shortMonth.format(asDate(`${key}-${String(slot).padStart(2, '0')}-01`)) : String(slot),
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
