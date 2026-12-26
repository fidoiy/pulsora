import { describe, expect, it } from 'vitest';
import { deviceOf, keepModel } from '../shared/devices';
import { messageOf, placeOf } from '../shared/errors';
import { addDays, comparisonEnd, dayGridRange, isDate, isPeriod, periodRange, ratesAreOld, shiftPeriod } from '../shared/dates';
import { isPage, rightAddress } from '../shared/pages';
import { amountToInput, commaToPoint, conversionFactor, groupAmountInput, MAX_AMOUNT, parseAmount } from '../shared/money';
import { newRecoveryCode, readRecoveryCode } from '../shared/recovery';
import { byKind, isWallet, nextId, spreadDifference, type WalletId } from '../shared/wallets';
import { checkCategory, checkEmail, checkTransaction } from '../shared/validation';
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
  it('takes a comma as the decimal point only where one was meant', () => {
    expect(commaToPoint('1,250,', 6, '1,250')).toBe('1,250.');
    expect(commaToPoint('1,2505', 6, '1,250')).toBe('1,2505');
    expect(commaToPoint('1,25', 4, '1,250')).toBe('1,25');
    expect(commaToPoint('1 250,50', 8, '')).toBe('1 250.50');
    expect(commaToPoint('1,250,000', 9, '')).toBe('1,250,000');
  });
  it('formats with the currency and a real minus', () => {
    const format = createFormat('en', 'UZS', { today: 'Today', yesterday: 'Yesterday' });
    expect(format.money(125_000_000, '−')).toBe('−1,250,000\u00a0sum');
    const words = { today: '', yesterday: '' };
    expect(createFormat('uz', 'UZS', words).money(100)).toBe('1\u00a0so‘m');
    expect(['UZS', 'KGS', 'USD'].map((code) => createFormat('ru', code, words).money(100))).toEqual(['1\u00a0сум', '1\u00a0сом', '1\u00a0USD']);
    expect(format.number(-30_000)).toBe('−300');
    expect(format.number(1250)).toBe('12.50');
    expect(format.percent(0.002)).toBe('<1%');
  });
  it('does not round small sums away', () => {
    const format = createFormat('en', 'USD', { today: 'Today', yesterday: 'Yesterday' });
    expect([4567, 25, 140_567, 100_000_000].map(format.compact)).toEqual(['45.67', '0.25', '1.4K', '1M']);
    expect([40.4, 340, 1_240_000.7].map(format.rounded)).toEqual(['0.40', '3.40', '12,400']);
  });
  it('converts through the rate in UZS', () => {
    const uzs = { UZS: 1, USD: 12_000, EUR: 13_200 };
    expect(conversionFactor(uzs, 'USD', 'UZS')).toBe(12_000);
    expect(conversionFactor(uzs, 'EUR', 'USD')).toBeCloseTo(1.1, 12);
    expect(conversionFactor(uzs, 'USD', 'USD')).toBe(1);
  });
});

describe('dates', () => {
  it('exchange rates are old after ten days, longer than any holidays', () => {
    expect(ratesAreOld('2026-12-16', '2026-12-26')).toBe(false);
    expect(ratesAreOld('2026-12-15', '2026-12-26')).toBe(true);
    expect(ratesAreOld(null, '2026-12-26')).toBe(true);
  });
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

describe('picked dates', () => {
  it('are checked, and compared with as many days before', () => {
    expect(isPeriod('range', '2026-11-05_2026-12-10')).toBe(true);
    for (const bad of ['2026-12-10_2026-11-05', '2026-11-05', '2026-11-05_', '2026-11-05_2026-11-31', '2026-11-05_2026-11-06_2026-11-07']) expect(isPeriod('range', bad)).toBe(false);
    expect(periodRange('range', '2026-12-01_2026-12-10')).toEqual({ from: '2026-12-01', to: '2026-12-10', slots: 10 });
    expect(shiftPeriod('range', '2026-12-01_2026-12-10', -1)).toBe('2026-11-21_2026-11-30');
    expect(comparisonEnd('range', '2026-12-01_2026-12-10', '2026-12-23')).toEqual({ to: '2026-11-30', partial: false });
    // On its last day the period is whole
    expect(comparisonEnd('range', '2026-12-01_2026-12-10', '2026-12-10')).toEqual({ to: '2026-11-30', partial: false });
    expect(comparisonEnd('range', '2026-12-01_2026-12-10', '2026-12-09')).toEqual({ to: '2026-11-29', partial: true });
  });
  it('fill 13 weeks of squares, or up to a year', () => {
    expect(dayGridRange('range', '2026-12-01_2026-12-10', '2026-12-23')).toEqual({ from: '2026-09-14', to: '2026-12-13' });
    expect(dayGridRange('range', '2026-03-01_2026-12-10', '2026-12-23')).toEqual({ from: '2026-03-01', to: '2026-12-13' });
    expect(dayGridRange('range', '1990-01-01_2026-12-10', '2026-12-23').from).toBe('2025-12-08');
  });
});

describe('validation', () => {
  const good = { type: 'expense', amount: 5000, categoryId: null, note: '  tea \n and  bread ', date: '2026-12-01' };
  it('cleans a good record', () => {
    expect(checkTransaction(good, '2026-12-23')).toEqual({ ok: true, value: { ...good, note: 'tea and bread', wallet: null, need: null, person: null, due: null } });
    expect(checkTransaction({ ...good, wallet: 'humo' }, '2026-12-23')).toMatchObject({ ok: true, value: { wallet: 'humo' } });
    expect(checkTransaction({ ...good, wallet: 'amex' }, '2026-12-23')).toMatchObject({ ok: false, field: 'wallet' });
  });
  it('keeps how much an expense is needed, and never for income', () => {
    expect(checkTransaction({ ...good, need: 'want' }, '2026-12-23')).toMatchObject({ ok: true, value: { need: 'want' } });
    expect(checkTransaction({ ...good, need: 'want', type: 'income' }, '2026-12-23')).toMatchObject({ ok: true, value: { need: null } });
    for (const need of ['other', 5, '']) expect(checkTransaction({ ...good, need }, '2026-12-23')).toMatchObject({ ok: false, field: 'need' });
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

it('a recovery code is read the way people type it', () => {
  const codes = Array.from({ length: 200 }, newRecoveryCode);
  expect(new Set(codes).size).toBe(200);
  for (const code of codes) expect(readRecoveryCode(` ${code.toLowerCase().replaceAll('-', ' ')} `)).toBe(code.replaceAll('-', ''));
  expect(readRecoveryCode('OIL0-OIL0')).toBe('0110'.repeat(2));
  for (const bad of ['', 'AAAA', 'U'.repeat(8), 'A'.repeat(9), '-'.repeat(8), null, 5]) expect(readRecoveryCode(bad)).toBeNull();
});

it('a recorded error keeps no ids, addresses or values', () => {
  expect(placeOf('PUT', '/api/transactions/3f2b9c1e-aa')).toBe('PUT /api/transactions/…');
  expect(messageOf(new Error('Bad "my salary" of aziza@example.com, 7654321'))).toBe('Error: Bad … of … …');
});

describe('a new total', () => {
  const wallets = [{ kind: 'cash', balance: 50 }, { kind: 'humo', balance: 30 }, { kind: 'visa', balance: 100 }] as const;
  const after = (difference: number) => Object.fromEntries(spreadDifference([...wallets], difference).map(({ wallet, to }) => [wallet.kind, to]));
  it('adds to cash, and takes from cash before the fullest card', () => {
    expect(after(20)).toEqual({ cash: 70 });
    expect(after(-20)).toEqual({ cash: 30 });
    expect(after(-120)).toEqual({ cash: 0, visa: 30 });
    expect(after(-180)).toEqual({ cash: 0, visa: 0, humo: 0 });
    expect(after(0)).toEqual({});
  });
  it('is exact also with a card in another currency', () => {
    const mixed = [{ kind: 'cash', balance: 0, rate: 1 }, { kind: 'visa', balance: 120_000, rate: 12_000 }] as const;
    for (const difference of [-1, -5000, -12_000, -119_999, -120_000]) {
      const parts = spreadDifference([...mixed], difference);
      const left = mixed.reduce((sum, wallet) => sum + (parts.find((part) => part.wallet === wallet)?.to ?? wallet.balance), 0);
      expect(left).toBe(120_000 + difference);
      for (const { own, to, wallet } of parts) expect(own * wallet.rate).toBe(to);
    }
    // 9 cents at 12,350.55 are 111,154.95: to the nearest, as everywhere
    expect(spreadDifference([{ kind: 'cash', balance: 0 }, { kind: 'visa', balance: 123_506, rate: 12_350.55 }], -1).map(({ to, own }) => [to, own])).toEqual([[12_350, 12_350], [111_155, 9]]);
  });
});

describe('cards', () => {
  it('get the first free number of their kind', () => {
    expect(nextId('humo', [])).toBe('humo');
    expect(nextId('humo', ['cash', 'humo'])).toBe('humo-2');
    expect(nextId('humo', ['humo', 'humo-3'])).toBe('humo-2');
    expect(nextId('cash', ['cash'])).toBeNull();
    expect(nextId('visa', ['visa', ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `visa-${n}` as WalletId)])).toBeNull();
  });
  it('are known by a strict id, and stand in the order of their kinds', () => {
    for (const good of ['cash', 'humo', 'uzum-9']) expect(isWallet(good)).toBe(true);
    for (const bad of ['cash-2', 'humo-1', 'humo-10', 'humo-2 ', 'HUMO', '', null, 5]) expect(isWallet(bad)).toBe(false);
    expect((['visa', 'humo-2', 'cash', 'humo'] as WalletId[]).sort(byKind)).toEqual(['cash', 'humo', 'humo-2', 'visa']);
  });
});

it('the other addresses of the site lead to the right one, and nothing else does', () => {
  const to = (address: string) => rightAddress(new URL(address));
  expect(to('http://pulsora.uz/stats?a=1')).toBe('https://pulsora.uz/stats?a=1');
  expect(to('https://www.pulsora.uz/')).toBe('https://pulsora.uz/');
  expect(to('http://www.pulsora.uz//evil.example/')).toBe('https://pulsora.uz//evil.example/');
  expect(to('https://pulsora.asrorshef.workers.dev/register')).toBe('https://pulsora.uz/register');
  for (const right of ['https://pulsora.uz/', 'http://localhost:8787/', 'http://127.0.0.1:8799/login']) expect(to(right)).toBeNull();
  expect(['/', '/login', '/login/', '/admin'].every(isPage)).toBe(true);
  expect(['/x', '/login/x', '//', ''].some(isPage)).toBe(false);
});

it('a device is named by its kind and browser, without versions', () => {
  const like = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0';
  expect([
    `Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) ${like} Version/19.0 Mobile/15E148 Safari/604.1`,
    `Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) ${like} Mobile/15E148`,
    `Mozilla/5.0 (Linux; Android 10; K) ${chrome} Mobile Safari/537.36`,
    `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`,
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Safari/537.36 Edg/140.0.0.0`,
    `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${chrome} Safari/537.36`,
    'curl/8.0',
    '',
  ].map((text) => deviceOf(text))).toEqual(['iPhone • Safari', 'iPhone', 'Android • Chrome', 'Android • Samsung Internet', 'Windows • Edge', 'Mac • Chrome', '', '']);
  const android = `Mozilla/5.0 (Linux; Android 10; K) ${chrome} Mobile Safari/537.36`;
  expect(deviceOf(android, '"SM-S911B"')).toBe('Android SM-S911B • Chrome');
  expect(deviceOf(android, '""')).toBe('Android • Chrome');
  expect(keepModel('Android SM-S911B • Chrome', 'Android • Chrome')).toBe('Android SM-S911B • Chrome');
  expect(keepModel('Android • Chrome', 'Windows • Chrome')).toBe('Windows • Chrome');
});
