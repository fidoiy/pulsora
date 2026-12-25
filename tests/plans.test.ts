import { describe, expect, it } from 'vitest';
import { debtsOf, type DebtRow } from '../shared/debts';
import { shareOf } from '../shared/goals';
import { frequentOf } from '../shared/ledger';
import { nextDate, recordIdOf } from '../shared/repeats';
import type { Transaction } from '../shared/types';
import { checkCategory, checkGoal, checkTransaction } from '../shared/validation';

let at = 0;
const row = (slug: string, amount: number, person = 'Ali', date = '2026-12-01', due: string | null = null): DebtRow => ({ slug, amount, person, date, due, createdAt: ++at });

describe('debts', () => {
  it('are what was lent less what came back, apart for each side and person', () => {
    expect(debtsOf([row('debtLent', 500), row('debtReturned', 200), row('debtIncome', 300), row('debtLent', 50, 'Vali'), row('food', 999)])).toEqual([
      { side: 'owed', person: 'Ali', left: 300, total: 500, due: null }, { side: 'owe', person: 'Ali', left: 300, total: 300, due: null }, { side: 'owed', person: 'Vali', left: 50, total: 50, due: null },
    ]);
  });
  it('are gone when paid back, also with more than was borrowed, and begin anew', () => {
    expect(debtsOf([row('debtIncome', 300), row('debtExpense', 350)])).toEqual([]);
    expect(debtsOf([row('debtIncome', 300), row('debtExpense', 300), row('debtIncome', 70)])).toMatchObject([{ left: 70, total: 70 }]);
  });
  it('close the oldest part first, so the day is that of what is still open', () => {
    const rows = [row('debtLent', 100, 'Ali', '2026-11-01', '2026-12-01'), row('debtLent', 100, 'Ali', '2026-11-05', '2026-12-20')];
    expect(debtsOf(rows)).toMatchObject([{ left: 200, due: '2026-12-01' }]);
    expect(debtsOf([...rows, row('debtReturned', 100)])).toMatchObject([{ left: 100, due: '2026-12-20' }]);
  });
  it('do not split one person by capital letters, and show the nearest day first', () => {
    expect(debtsOf([row('debtLent', 1, 'ali'), row('debtLent', 2, 'Ali'), row('debtLent', 1, 'Vali', '2026-12-01', '2026-12-09')])).toMatchObject([{ person: 'Vali' }, { person: 'Ali', left: 3 }]);
  });
});

describe('records that come again', () => {
  it('keep their day of the month through shorter months', () => {
    expect(nextDate('month', '2027-01-31', 31)).toBe('2027-02-28');
    expect(nextDate('month', '2027-02-28', 31)).toBe('2027-03-31');
    expect(nextDate('month', '2026-12-05', 5)).toBe('2027-01-05');
    expect(nextDate('year', '2028-02-29', 29)).toBe('2029-02-28');
    expect(nextDate('week', '2026-12-28', 28)).toBe('2027-01-04');
  });
  it('name the record of a day, so it is never made twice', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    expect(recordIdOf(id, '2026-12-25')).toBe('0f8fad5b-d9cb-469f-a165-708620261225');
  });
});

it('a debt and a limit are checked', () => {
  const record = (more: object) => checkTransaction({ type: 'expense', amount: 1, date: '2026-12-01', ...more }, '2026-12-25');
  expect(record({})).toMatchObject({ value: { person: null, due: null } });
  expect(record({ person: '  Ali   aka ', due: '2027-01-01' })).toMatchObject({ value: { person: 'Ali aka', due: '2027-01-01' } });
  expect(record({ person: 'x'.repeat(61) })).toMatchObject({ field: 'person', error: 'too_long' });
  expect(record({ due: '2027-02-30' })).toMatchObject({ field: 'due', error: 'invalid_date' });
  const category = (limit?: unknown) => checkCategory({ name: 'A', icon: 'paw', color: 'teal', limit });
  expect([category(), category(null), category(5)]).toMatchObject([{ value: { limit: undefined } }, { value: { limit: null } }, { value: { limit: 5 } }]);
  expect(category(0)).toMatchObject({ field: 'limit' });
});

describe('what is written down often', () => {
  const today = '2026-12-25';
  const one = (more: Partial<Transaction> = {}) => ({ type: 'expense', amount: 2500, walletAmount: null, categoryId: 'bus', note: '', wallet: 'cash', need: null, date: '2026-12-20', person: '', ...more }) as Transaction;
  const times = (n: number, more: Partial<Transaction> = {}) => Array.from({ length: n }, () => one(more));
  const categories = [{ id: 'bus', slug: 'transport' }, { id: 'lent', slug: 'debtLent' }];
  const found = (records: Transaction[]) => frequentOf(records, categories, today);

  it('is the same record at least three times in sixty days', () => {
    expect(found(times(2))).toEqual([]);
    expect(found(times(3))).toEqual([{ type: 'expense', amount: 2500, categoryId: 'bus', note: '', wallet: 'cash', need: null }]);
    expect(found([...times(2), one({ date: '2026-10-25' })])).toEqual([]);
    expect(found([...times(2), one({ amount: 2600 })])).toEqual([]);
    // Paid from different wallets it is still the same, and the latest one stands
    expect(found([one({ wallet: 'humo' }), ...times(2)])).toMatchObject([{ amount: 2500, wallet: 'humo' }]);
    expect(found([...times(2), one({ wallet: 'visa', walletAmount: 2500 })])).toEqual([]);
  });
  it('counts in the currency of the card, and is the most frequent first, four at most', () => {
    expect(found(times(3, { walletAmount: 20 }))).toMatchObject([{ amount: 20 }]);
    expect(found([3, 4, 5, 6, 7].flatMap((n) => times(n, { amount: n }))).map(({ amount }) => amount)).toEqual([7, 6, 5, 4]);
  });
  it('is never a debt, and takes the latest choice of need', () => {
    expect(found([...times(3, { categoryId: 'lent' }), ...times(3, { person: 'Ali' })])).toEqual([]);
    expect(found([one({ need: 'want' }), ...times(2)])).toMatchObject([{ need: 'want' }]);
  });
});

it('a goal is checked', () => {
  const goal = (more: object = {}) => checkGoal({ name: ' My  car ', icon: 'car', target: 100, saved: 0, ...more });
  expect(goal()).toEqual({ ok: true, value: { name: 'My car', icon: 'car', target: 100, saved: 0 } });
  expect(goal({ saved: 150 })).toMatchObject({ ok: true });
  expect([goal({ name: ' ' }), goal({ icon: 'pig' }), goal({ target: 0 }), goal({ target: 1.5 }), goal({ saved: -1 })])
    .toMatchObject([{ field: 'name' }, { field: 'icon' }, { field: 'target' }, { field: 'target' }, { field: 'saved', error: 'goal_too_little' }]);
});

describe('how far a goal is', () => {
  it('is a whole percent for every sum, and a hundred only at the end', () => {
    for (let percent = 0; percent <= 100; percent++) expect(shareOf({ saved: percent * 100, target: 10_000 })).toBe(percent / 100);
    expect(shareOf({ saved: 99_999, target: 100_000 })).toBe(0.99);
    expect(shareOf({ saved: 300, target: 200 })).toBe(1.5);
  });
});
