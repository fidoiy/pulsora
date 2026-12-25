import { describe, expect, it } from 'vitest';
import { debtsOf, type DebtRow } from '../shared/debts';
import { nextDate, recordIdOf } from '../shared/repeats';
import { checkCategory, checkTransaction } from '../shared/validation';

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
