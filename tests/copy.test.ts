import { describe, expect, it } from 'vitest';
import type { Copy, Summary, TransactionPage, Wallet } from '../shared/types';
import { answerFrom, canWait, mended, withChanges, type Change } from '../src/lib/copy';

const wallet = (id: string, more: Partial<Wallet> = {}) => ({ id, kind: id.split('-')[0], name: '', balance: 0, own: 0, rate: 1, currency: 'UZS', count: 0, usedAt: 0, date: null, ...more }) as Wallet;
const record = (id: string, more: object = {}) => ({
  id, type: 'expense', amount: 100, currency: 'UZS', categoryId: 'food', note: '', date: '2026-12-10', wallet: 'cash', walletAmount: null, need: null, person: '', due: null, rev: '', createdAt: 10, ...more,
}) as Copy['records'][number];
const category = (id: string, more: object = {}) => ({ id, type: 'expense', slug: null, name: id, icon: 'dots', color: 'blue', need: 'need', count: 0, limit: null, ...more }) as Copy['categories'][number];
const copy = (more: Partial<Copy> = {}): Copy => ({
  user: { id: 'u', email: '', name: 'A', lastName: '', photo: '', currency: 'UZS', locale: 'en', admin: 0, verified: 1, locked: 0 },
  records: [], transfers: [], categories: [category('food'), category('fun', { need: 'want' }), category('salary', { type: 'income', need: null })],
  wallets: [wallet('cash', { own: 1000, balance: 1000 }), wallet('visa', { currency: 'USD', rate: 12_000, own: 5, balance: 60_000 })],
  dates: [], rates: { uzs: { UZS: 1, USD: 12_000 }, date: '2026-12-20' }, ...more,
});
const body = (id: string, more: object = {}) => ({ id, type: 'expense', amount: 300, currency: 'UZS', categoryId: 'food', note: 'x', date: '2026-12-11', wallet: 'cash', need: null, ...more });
const add = (id: string, more: object = {}, at = 20): Change => ({ method: 'POST', path: '/transactions', body: body(id, more), at });
const purse = (state: Copy, id: string) => state.wallets.find((one) => one.id === id)!;

describe('changes made without the internet', () => {
  it('only records and transfers can wait', () => {
    for (const path of ['/transactions', '/transactions/a', '/transfers', '/transfers/a']) expect(canWait('POST', path)).toBe(true);
    for (const [method, path] of [['GET', '/transactions'], ['POST', '/wallets'], ['PATCH', '/me'], ['DELETE', '/transactions/a/b'], ['POST', '/transactions?x']] as const) expect(canWait(method, path)).toBe(false);
  });
  it('nothing to change gives the same copy back', () => {
    const state = copy();
    expect(withChanges(state, [])).toBe(state);
  });
  it('a new expense takes from its wallet and counts for its category', () => {
    const next = withChanges(copy(), [add('a')]);
    expect(next.records.map(({ id }) => id)).toEqual(['a']);
    expect(purse(next, 'cash')).toMatchObject({ own: 700, balance: 700, count: 1, usedAt: 20, date: null });
    expect(next.categories.find(({ id }) => id === 'food')!.count).toBe(1);
  });
  it('sending the same change twice changes nothing more', () => {
    expect(withChanges(copy(), [add('a'), add('a')])).toEqual(withChanges(copy(), [add('a')]));
  });
  it('an income moves the day of its wallet, unless a later choice by hand stands', () => {
    const income = add('a', { type: 'income', categoryId: 'salary' });
    expect(purse(withChanges(copy(), [income]), 'cash').date).toBe('2026-12-11');
    expect(purse(withChanges(copy({ dates: [{ id: 'cash', date: '2026-12-01', setAt: 50 }] }), [income]), 'cash').date).toBe('2026-12-01');
  });
  it('changing and deleting give the money back first', () => {
    const start = copy({ records: [record('a')] });
    const changed = withChanges(start, [{ method: 'PUT', path: '/transactions/a', body: body('a', { amount: 250 }), at: 30 }]);
    expect(purse(changed, 'cash').own).toBe(850);
    expect(changed.records[0]).toMatchObject({ amount: 250, createdAt: 10 });
    const gone = withChanges(start, [{ method: 'DELETE', path: '/transactions/a', at: 30 }]);
    expect(gone.records).toEqual([]);
    expect(purse(gone, 'cash').own).toBe(1100);
  });
  it('every change gives the record a new version, so the next one is made on top of it', () => {
    const start = copy({ records: [record('a', { rev: 'one' })] });
    const put = (rev?: string): Change => ({ method: 'PUT', path: '/transactions/a', body: body('a', { rev }), at: 30 });
    expect(withChanges(start, [put('two')]).records[0]!.rev).toBe('two');
    expect(withChanges(start, [put('two'), put('three')]).records[0]!.rev).toBe('three');
    // A page opened before there were versions sends none.
    expect(withChanges(start, [put()]).records[0]!.rev).toBe('one');
  });
  it('a debt keeps its name and day when an old page sends none', () => {
    const start = copy({ records: [record('a', { person: 'Ali', due: '2026-12-30' })] });
    const put = (more: object): Change => ({ method: 'PUT', path: '/transactions/a', body: body('a', more), at: 30 });
    expect(withChanges(start, [put({})]).records[0]).toMatchObject({ person: 'Ali', due: '2026-12-30' });
    expect(withChanges(start, [put({ person: 'Vali', due: null })]).records[0]).toMatchObject({ person: 'Vali', due: null });
  });
  it('a change of a record that is gone is left out', () => {
    const next = withChanges(copy(), [{ method: 'PUT', path: '/transactions/no', body: body('no'), at: 1 }, { method: 'PUT', path: '/transfers/no', body: {}, at: 1 }, { method: 'DELETE', path: '/transfers/no', at: 1 }]);
    expect([next.records, next.transfers]).toEqual([[], []]);
    expect(purse(next, 'cash').own).toBe(1000);
  });
  it('a card in another currency keeps both sums', () => {
    expect(withChanges(copy(), [add('a', { wallet: 'visa', currency: 'USD', amount: 2 })]).records[0]).toMatchObject({ amount: 24_000, walletAmount: 2 });
    expect(withChanges(copy(), [add('a', { wallet: 'visa', currency: 'UZS', amount: 24_000 })]).records[0]).toMatchObject({ amount: 24_000, walletAmount: 2 });
    // Worth less than one cent, but a record is never nothing.
    expect(withChanges(copy(), [add('a', { wallet: 'visa', currency: 'UZS', amount: 5 })]).records[0]!.walletAmount).toBe(1);
  });
  it('an untouched sum keeps its old rate', () => {
    const start = copy({ records: [record('a', { wallet: 'visa', amount: 22_000, walletAmount: 2 })] });
    const next = withChanges(start, [{ method: 'PUT', path: '/transactions/a', body: body('a', { wallet: 'visa', currency: 'USD', amount: 2, note: 'new' }), at: 30 }]);
    expect(next.records[0]).toMatchObject({ amount: 22_000, walletAmount: 2, note: 'new' });
  });
  it('a transfer moves money between wallets and goes back when deleted', () => {
    const transfer = { method: 'POST', path: '/transfers', at: 40, body: { id: 't', from: 'visa', to: 'cash', amount: 2, received: 25_000, currency: 'USD', receivedCurrency: 'UZS', note: '', date: '2026-12-12' } };
    const moved = withChanges(copy(), [transfer]);
    expect([purse(moved, 'visa').own, purse(moved, 'visa').balance, purse(moved, 'cash').own]).toEqual([3, 36_000, 26_000]);
    expect(moved.transfers[0]).toMatchObject({ amount: 24_000, to: { amount: 25_000 } });
    const back = withChanges(copy(), [transfer, { method: 'DELETE', path: '/transfers/t', at: 41 }]);
    expect([purse(back, 'visa').own, purse(back, 'cash').own]).toEqual([5, 1000]);
  });
});

describe('answers from the copy', () => {
  const records = [
    record('d', { date: '2026-12-20', createdAt: 4, amount: 400, note: 'Taxi home', categoryId: null }),
    record('c', { date: '2026-12-10', createdAt: 3, amount: 300, wallet: 'visa', categoryId: 'fun' }),
    record('b', { date: '2026-12-10', createdAt: 2, amount: 200, need: 'must' }),
    record('a', { date: '2026-11-05', createdAt: 1, amount: 1000, type: 'income', categoryId: 'salary' }),
  ];
  const transfers = [{ id: 't', type: 'transfer', amount: 5, currency: 'UZS', note: 'to card', date: '2026-12-15', from: { wallet: 'cash', amount: 5, currency: 'UZS' }, to: { wallet: 'visa', amount: 5, currency: 'UZS' }, createdAt: 9 }] as Copy['transfers'];
  const state = copy({ records, transfers });
  const page = (query: string) => answerFrom(state, `/transactions?${query}`) as TransactionPage;
  const ids = (query: string) => page(query).items.map(({ id }) => id);

  it('knows only what is in the copy', () => {
    expect(answerFrom(state, '/categories')).toEqual({ categories: state.categories });
    expect(answerFrom(state, '/wallets')).toEqual({ wallets: state.wallets, transfers: true });
    expect(answerFrom(state, '/me/rates')).toBe(state.rates);
    expect(answerFrom(copy({ rates: null }), '/me/rates')).toBeUndefined();
    expect(answerFrom(state, '/admin')).toBeUndefined();
    // A copy made before there were any does not know them.
    expect(answerFrom(state, '/repeats')).toBeUndefined();
    expect(answerFrom(copy({ repeats: [] }), '/repeats')).toEqual({ repeats: [] });
    expect(answerFrom(state, '/goals')).toBeUndefined();
    expect(answerFrom(copy({ goals: [] }), '/goals')).toEqual({ goals: [] });
  });
  it('filters like the server', () => {
    expect(ids('type=expense')).toEqual(['d', 'c', 'b']);
    expect(ids('from=2026-12-10&to=2026-12-10')).toEqual(['c', 'b']);
    expect(ids('category=none')).toEqual(['d']);
    expect(ids('category=fun')).toEqual(['c']);
    expect(ids('need=must')).toEqual(['b']);
    expect(ids('need=want')).toEqual(['c']);
    expect(ids('wallet=card')).toEqual(['c']);
    expect(ids('q=TAXI')).toEqual(['d']);
    expect(ids('q=zzz&matching=salary')).toEqual(['a']);
  });
  it('puts transfers in only when asked, and never into a filter', () => {
    expect(ids('')).not.toContain('t');
    expect(ids('transfers=1')).toEqual(['d', 't', 'c', 'b', 'a']);
    expect(ids('transfers=1&type=expense')).not.toContain('t');
    expect(ids('transfers=1&q=card')).toEqual(['t']);
    expect(ids('transfers=all&q=zzz')).toEqual(['t']);
  });
  it('pages without losing or repeating a record', () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const next: TransactionPage = page(`transfers=1&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      seen.push(...next.items.map(({ id }) => id));
      expect(next.total === null).toBe(cursor !== null);
      cursor = next.nextCursor;
    } while (cursor);
    expect(seen).toEqual(['d', 't', 'c', 'b', 'a']);
    // A page that is exactly full is the last one.
    expect([page('transfers=1&limit=5').nextCursor, page('transfers=1&limit=4').nextCursor]).toEqual([null, '2026-12-10|2|b']);
  });
  it('totals the whole filter and its wallets', () => {
    expect(page('type=expense&limit=1')).toMatchObject({ total: { count: 3, amount: 900 }, wallets: [{ id: 'cash', amount: 600 }, { id: 'visa', amount: 300 }] });
    expect(page('q=nothing')).toMatchObject({ items: [], nextCursor: null, total: { count: 0, amount: 0 }, wallets: [] });
  });
  it('sums up a month, a year and picked days', () => {
    const month = answerFrom(state, '/summary?view=month&period=2026-12&today=2026-12-25') as Summary;
    expect(month).toMatchObject({
      since: '2026-11-05', allTime: { income: 1000, expense: 900 }, current: { income: 0, expense: 900 }, after: { income: 0, expense: 0 }, previous: { income: 1000, expense: 0 }, previousIsPartial: true,
      series: [{ slot: 10, income: 0, expense: 500 }, { slot: 20, income: 0, expense: 400 }],
      days: [{ date: '2026-12-10', amount: 500 }, { date: '2026-12-20', amount: 400 }],
    });
    expect(month.categories.map(({ categoryId, amount }) => [categoryId, amount])).toEqual([[null, 400], ['fun', 300], ['food', 200]]);
    expect(new Map(month.needs.map(({ need, amount }) => [need, amount]))).toEqual(new Map([[null, 400], ['want', 300], ['must', 200]]));
    expect((answerFrom(state, '/summary?view=year&period=2026&today=2026-12-25') as Summary).series.map(({ slot }) => slot)).toEqual([11, 12]);
    expect((answerFrom(state, '/summary?view=range&period=2026-12-09_2026-12-10&today=2026-12-25') as Summary).series).toEqual([{ slot: 2, income: 0, expense: 500 }]);
  });
  it('what came after a period begins the day after its last one', () => {
    const after = (days: string) => (answerFrom(state, `/summary?view=range&period=${days}&today=2026-12-25`) as Summary).after;
    expect(after('2026-12-09_2026-12-10')).toEqual({ income: 0, expense: 400 });
    expect(after('2026-12-09_2026-12-20')).toEqual({ income: 0, expense: 0 });
  });
  it('an empty copy has no first record', () => {
    expect(answerFrom(copy(), '/summary?view=month&period=2026-12&today=2026-12-25')).toMatchObject({ since: null, current: { income: 0, expense: 0 }, series: [], needs: [] });
  });
});

describe('a refused record', () => {
  it('goes to cash and out of a category that is gone', () => {
    expect(mended(add('a', { wallet: 'humo', categoryId: 'gone' }), copy())!.body).toMatchObject({ wallet: 'cash', categoryId: null, amount: 300 });
  });
  it('is converted when the currency has changed', () => {
    expect(mended(add('a', { wallet: 'visa', amount: 24_000 }), copy())!.body).toMatchObject({ currency: 'USD', amount: 2 });
  });
  it('cannot be helped without rates, and transfers never can', () => {
    expect(mended(add('a', { wallet: 'visa' }), copy({ rates: null }))).toBeNull();
    expect(mended({ method: 'POST', path: '/transfers', body: {}, at: 1 }, copy())).toBeNull();
    expect(mended({ method: 'DELETE', path: '/transactions/a', at: 1 }, copy())).toBeNull();
  });
});
