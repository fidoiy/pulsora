import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALES } from '../shared/locales';
import { checkLastName, checkName, checkPassword, checkTransfer, normalizeEmail } from '../shared/validation';
import { currencyName, dateFormat } from '../src/i18n/intl';
import { createFormat } from '../src/lib/format';

const words = { today: 'T', yesterday: 'Y' };
const inEach = <T>(use: (format: ReturnType<typeof createFormat>) => T) => Object.fromEntries(LOCALES.map((locale) => [locale, use(createFormat(locale, 'UZS', words))]));

describe('dates and sums in every language', () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 11, 25, 12) }); });
  afterEach(() => { vi.useRealTimers(); });

  it('names days, also today, yesterday and another year', () => {
    const days = (name: 'day' | 'dayBrief') => inEach((format) => ['2026-12-25', '2026-12-24', '2026-12-03', '2025-12-03'].map(format[name]));
    expect(days('day')).toEqual({
      en: ['T', 'Y', 'December 3', 'December 3, 2025'], ru: ['T', 'Y', '3 декабря', '3 декабря 2025'], uz: ['T', 'Y', '3-dekabr', '3-dekabr, 2025'],
    });
    expect(days('dayBrief').uz).toEqual(['T', 'Y', '3-dek', '3-dek, 2025']);
  });
  it('names periods', () => {
    expect(inEach((format) => [format.period('month', '2026-12'), format.monthBrief('2026-06'), format.period('year', '2026')])).toEqual({
      en: ['December 2026', 'Jun 2026', '2026'], ru: ['Декабрь 2026', 'Июн 2026', '2026'], uz: ['Dekabr 2026', 'Iyn 2026', '2026'],
    });
    expect(inEach((format) => [format.periodShort('month', '2026-11', '2026-12'), format.periodShort('month', '2025-12', '2026-01')])).toMatchObject({ uz: ['noyabr', 'dekabr 2025'], ru: ['ноябрь', 'декабрь 2025'] });
  });
  it('names ranges inside a month, over months and over years', () => {
    const { format } = { format: createFormat('uz', 'UZS', words) };
    expect(['2026-12-01_2026-12-15', '2026-11-28_2026-12-05', '2025-12-30_2026-01-02', '2026-12-01_2026-12-01'].map((key) => format.period('range', key)))
      .toEqual(['1–15-dek, 2026', '28-noy – 5-dek, 2026', '30-dek, 2025 – 2-yan, 2026', '1-dek, 2026']);
  });
  it('names the parts of a chart', () => {
    expect(inEach((format) => [format.slot('year', '2026', 3), format.slotTick('year', '2026', 3), format.slotTick('month', '2026-12', 9), format.weekday(0)])).toMatchObject({
      uz: ['Mart', 'mar', '9', 'Du'], ru: ['Март', 'мар', '9', 'пн'], en: ['March', 'Mar', '9', 'Mon'],
    });
    expect(createFormat('uz', 'UZS', words).slot('range', '2026-12-30_2027-01-02', 3)).toBe('1-yanvar');
  });
  it('shortens large sums and never shows more than there is', () => {
    const large = (locale: string, sum: number) => { const one = createFormat(locale, 'UZS', words).large(sum * 100); return one && `${one.number} ${one.word}`; };
    expect([999_999.99, 1_000_000, 1_999_999, 999_999_999, 2.5e9, 7e12, -1_250_000].map((sum) => large('en', sum))).toEqual([null, '1 Mln', '1.99 Mln', '999.99 Mln', '2.5 Bln', '7 Trln', '1.25 Mln']);
    expect(['ru', 'uz'].map((locale) => large(locale, 3e9))).toEqual(['3 Млрд', '3 Mlrd']);
    expect(['ru', 'uz'].map((locale) => createFormat(locale, 'UZS', words).compact(99_996_000))).toEqual(['1\u00a0млн', '1\u00a0mln']);
  });
  it('writes a time and names currencies', () => {
    expect(LOCALES.map((locale) => dateFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(2026, 0, 1, 0, 5)))).toEqual(['00:05', '00:05', '00:05']);
    expect(currencyName('uz')('UZS')).toBe('O‘zbekiston so‘mi');
    expect(currencyName('uz')('XXX')).toBe('XXX');
    expect(currencyName('ru')('USD')).toMatch(/^Доллар/);
  });
});

describe('checks of the forms', () => {
  it('a name, a last name and a password', () => {
    expect([checkName(''), checkName('A'), checkName('x'.repeat(60)), checkName('x'.repeat(61))]).toEqual(['name_required', null, null, 'too_long']);
    expect([checkLastName(''), checkLastName('x'.repeat(61))]).toEqual([null, 'too_long']);
    expect(['1234567', '12345679', 'xy'.repeat(100), 'x'.repeat(201), 'пароль12345', 'pass\tword'].map(checkPassword)).toEqual(['password_short', null, null, 'too_long', 'password_latin', 'password_latin']);
    // The first ones anybody tries
    expect(['12345678', 'Password1', 'qwerty123', 'aaaaaaaaaa', '4567890123'].map(checkPassword)).toEqual(Array(5).fill('password_common'));
    expect([normalizeEmail(' A@B.UZ '), normalizeEmail(null), normalizeEmail(5)]).toEqual(['a@b.uz', '', '']);
  });
  it('a transfer', () => {
    const good = { from: 'cash', to: 'humo', amount: 5, note: ' a  b ', date: '2026-12-01' };
    const error = (change: object) => { const result = checkTransfer({ ...good, ...change }, '2026-12-25'); return result.ok ? null : `${result.field}:${result.error}`; };
    expect(checkTransfer(good, '2026-12-25')).toEqual({ ok: true, value: { ...good, received: null, note: 'a b' } });
    expect([{ from: 'x' }, { to: null }, { to: 'cash' }, { amount: 0 }, { received: -1 }, { received: 1e15 }, { date: '2026-12-26' }, { date: 'x' }, { note: 'x'.repeat(201) }, { received: 7 }].map(error))
      .toEqual(['from:wallet_not_found', 'to:wallet_not_found', 'to:invalid_request', 'amount:amount_required', 'received:amount_required', 'received:amount_too_big', 'date:date_in_future', 'date:invalid_date', 'note:too_long', null]);
  });
});
