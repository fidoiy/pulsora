import { describe, expect, it } from 'vitest';
import { addDays, comparisonEnd, isDate, isPeriod, periodRange, shiftPeriod } from '../shared/dates';
import { amountToInput, groupAmountInput, MAX_AMOUNT, parseAmount } from '../shared/money';
import { checkCategory, checkEmail, checkTransaction } from '../shared/validation';
import { niceStep } from '../src/components/charts';
import { createFormat } from '../src/lib/format';
import { passwordKey } from '../src/lib/password';

describe('money', () => {
  it('reads amounts the way people type them', () => {
    expect(parseAmount('1 250 000', 0)).toBe(1_250_000);
    expect(parseAmount('1,250,000', 0)).toBe(1_250_000);
    expect(parseAmount('12.5', 2)).toBe(1250);
    expect(parseAmount('0.07', 2)).toBe(7);
    for (const bad of ['', '-5', 'abc', '1.5', '1e5']) expect(parseAmount(bad, 0)).toBeNull();
    expect(parseAmount('1.234', 2)).toBeNull();
  });
  it('groups digits while typing and round-trips stored amounts', () => {
    expect(groupAmountInput('0012500 som', 0)).toBe('12,500');
    expect(groupAmountInput('1234.567', 2)).toBe('1,234.56');
    expect(groupAmountInput('.5', 2)).toBe('0.5');
    for (const [amount, decimals] of [[1, 0], [999, 0], [1_250_000, 0], [5, 2], [1250, 2], [120_000, 2]] as const) {
      expect(parseAmount(amountToInput(amount, decimals), decimals)).toBe(amount);
    }
  });
  it('formats with the currency and a real minus', () => {
    const format = createFormat('en', 'UZS', { today: 'Today', yesterday: 'Yesterday' });
    expect(format.money(1_250_000, '−')).toBe('−1,250,000\u00a0UZS');
    expect(format.number(-300)).toBe('−300');
    expect(format.percent(0.002)).toBe('<1%');
  });
});

describe('dates', () => {
  it('accepts only real calendar days', () => {
    expect(isDate('2028-02-29')).toBe(true);
    for (const bad of ['2027-02-29', '2026-13-01', '2026-00-10', '2026-1-1', '', null, 20260101]) expect(isDate(bad)).toBe(false);
    expect(isPeriod('month', '2026-12')).toBe(true);
    expect(isPeriod('month', '2026-13')).toBe(false);
    expect(isPeriod('year', '2026-12')).toBe(false);
  });
  it('moves across year ends', () => {
    expect(shiftPeriod('month', '2026-01', -1)).toBe('2025-12');
    expect(shiftPeriod('month', '2025-12', 1)).toBe('2026-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(periodRange('month', '2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29', slots: 29 });
  });
  it('compares a running period with the same part of the one before', () => {
    expect(comparisonEnd('month', '2026-12', '2026-12-23')).toEqual({ to: '2026-11-23', partial: true });
    expect(comparisonEnd('month', '2026-03', '2026-03-30')).toEqual({ to: '2026-02-28', partial: true });
    expect(comparisonEnd('month', '2026-11', '2026-12-23')).toEqual({ to: '2026-10-31', partial: false });
    expect(comparisonEnd('month', '2026-11', '2026-11-30')).toEqual({ to: '2026-10-31', partial: false });
    expect(comparisonEnd('year', '2026', '2026-12-23')).toEqual({ to: '2025-12-23', partial: true });
  });
});

describe('validation', () => {
  const good = { type: 'expense', amount: 5000, categoryId: null, note: '  tea \n and  bread ', date: '2026-12-01' };
  it('cleans a good record', () => {
    expect(checkTransaction(good, '2026-12-23')).toEqual({ ok: true, value: { ...good, note: 'tea and bread' } });
  });
  it('names the field and the reason for a bad one', () => {
    const error = (change: object) => {
      const result = checkTransaction({ ...good, ...change }, '2026-12-23');
      return result.ok ? null : `${result.field}:${result.error}`;
    };
    expect(error({ amount: 0 })).toBe('amount:amount_required');
    expect(error({ amount: 1.5 })).toBe('amount:amount_required');
    expect(error({ amount: '5' })).toBe('amount:amount_required');
    expect(error({ amount: MAX_AMOUNT + 1 })).toBe('amount:amount_too_big');
    expect(error({ date: '2026-12-24' })).toBe('date:date_in_future');
    expect(error({ date: '2026-02-30' })).toBe('date:invalid_date');
    expect(error({ note: 'x'.repeat(201) })).toBe('note:too_long');
    expect(error({ type: 'gift' })).toBe('type:invalid_request');
  });
  it('checks emails and categories', () => {
    expect(checkEmail('a@b.uz')).toBeNull();
    for (const bad of ['', 'a', 'a@b', 'a b@c.uz', 'a@.uz', 'a@b..uz']) expect(checkEmail(bad)).toBe('invalid_email');
    expect(checkCategory({ name: 'Pets', icon: 'paw', color: 'teal' }).ok).toBe(true);
    expect(checkCategory({ name: 'Pets', icon: '<svg>', color: 'teal' }).ok).toBe(false);
  });
});

it('the password key never changes, or nobody could sign in again', async () => {
  // Calculated independently with Python's hashlib.pbkdf2_hmac.
  expect(await passwordKey(' Aziza@Example.com ', 'correct horse 42')).toBe('25f5858222a7c952a686899e282862f16836a93d0dac352c9e84bde74a743c23');
});

it('chart axis steps are round and cover the maximum', () => {
  for (const max of [1, 7, 99, 1234, 8_500_000, 1e12]) {
    const step = niceStep(max, 4);
    expect(step * 4).toBeGreaterThanOrEqual(max);
    expect([1, 2, 2.5, 5]).toContain(Number((step / 10 ** Math.floor(Math.log10(step))).toPrecision(3)));
  }
});
