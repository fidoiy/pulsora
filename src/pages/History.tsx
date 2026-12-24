import { ArrowDownLeft, ArrowUpRight, Search } from 'lucide-react';
import { useState } from 'react';
import { NEEDS, type Need } from '../../shared/categories';
import { periodOf, periodRange, shiftPeriod } from '../../shared/dates';
import type { Summary, TransactionType } from '../../shared/types';
import { useEditor } from '../components/Layout';
import { TotalCard } from '../components/tiles';
import { TransactionTiles } from '../components/TransactionTiles';
import { Button, LoadError, Select, Skeleton } from '../components/ui';
import { useI18n } from '../i18n';
import { useData, useResource } from '../lib/data';
import { today } from '../lib/format';
import { addSearch, useRecords, useSearch } from '../lib/records';
import { walletName } from '../components/Wallets';

type Period = 'all' | 'thisMonth' | 'lastMonth' | 'thisYear';

const isNeed = (value: string): value is Need => (NEEDS as readonly string[]).includes(value);

function keyOf(period: Period) {
  const view = period === 'thisYear' || period === 'all' ? 'year' : 'month';
  const key = periodOf(view, today());
  return { view, key: period === 'lastMonth' ? shiftPeriod(view, key, -1) : key } as const;
}

export function History({ type }: { type: TransactionType }) {
  const { t, plural, categoryName, error: errorText } = useI18n();
  const { version, categories, categoryById, wallets } = useData();
  const openEditor = useEditor();
  const [period, setPeriod] = useState<Period>('thisMonth');
  const [category, setCategory] = useState('');
  const [wallet, setWallet] = useState('');
  const purses = wallets.data?.wallets ?? [];
  const picked = purses.some(({ id }) => id === wallet) ? wallet : '';
  const { text, setText, search, pick } = useSearch();

  const own = categories.data?.categories.filter((c) => c.type === type) ?? [];
  const params = new URLSearchParams({ type });
  const { view, key } = keyOf(period);
  const range = period === 'all' ? null : periodRange(view, key);
  if (range) {
    params.set('from', range.from);
    params.set('to', range.to);
  }
  const need = isNeed(category) ? category : null;
  if (need) params.set('need', need);
  else if (category === 'none' || categoryById.has(category)) params.set('category', category);
  if (picked) params.set('wallet', picked);
  addSearch(params, search, own, categoryName);
  const { page, items, cursor, more, ...first } = useRecords(`/transactions?${params}`, version);
  const now = today();
  const summary = useResource<Summary>(`/summary?view=${view}&period=${key}&today=${now}`, version);

  const narrowed = category !== '' || picked !== '' || search !== '';
  const filtered = period !== 'thisMonth' || narrowed;
  // An empty month is not an empty history.
  const hasAny = Boolean(summary.data?.allTime[type]);
  const unsure = page && !page.items.length && !filtered && !summary.data && !summary.error;

  const clear = () => {
    setPeriod('thisMonth');
    setCategory('');
    setWallet('');
    pick('');
  };
  const add = () => openEditor({ type });
  const isIncome = type === 'income';
  const Icon = isIncome ? ArrowDownLeft : ArrowUpRight;

  return (
    <>
      <header className="page-head page-head--icon">
        <Icon className="stat__icon" data-tone={type} size={40} aria-hidden="true" />
        <h1>{t(isIncome ? 'history.incomeTitle' : 'history.expenseTitle')}</h1>
      </header>
      {page?.total && page.total.count > 0 && (
        <TotalCard type={type} total={page.total.amount} records={plural('history.records', page.total.count)}
          wallets={purses.length > 1 ? page.wallets?.map((part) => ({ ...part, name: walletName(t, part.id, purses.find(({ id }) => id === part.id)?.name) })) : undefined} />
      )}

      {(filtered || hasAny || (page && page.items.length > 0)) && (
        <div className="filters">
          <label className="search">
            <span className="sr-only">{t('history.search')}</span>
            <Search size={20} aria-hidden="true" />
            <input type="search" value={text} maxLength={100} placeholder={t('history.find')} onChange={(event) => setText(event.target.value)} />
          </label>
          <Select label={t('history.period')} value={period} onChange={(value) => setPeriod(value as Period)}>
            <option value="thisMonth">{t('history.thisMonth')}</option>
            <option value="lastMonth">{t('history.lastMonth')}</option>
            <option value="thisYear">{t('history.thisYear')}</option>
            <option value="all">{t('history.allTime')}</option>
          </Select>
          <Select label={t('history.category')} value={category} onChange={setCategory}>
            <option value="">{t('history.allCategories')}</option>
            {type === 'expense' && NEEDS.map((one) => <option key={one} value={one}>{t(`needs.${one}`)}</option>)}
            {own.map((c) => <option key={c.id} value={c.id}>{categoryName(c)}</option>)}
            <option value="none">{t('common.uncategorized')}</option>
          </Select>
          {purses.length > 1 && (
            <Select label={t('wallet.title')} value={picked} onChange={setWallet}>
              <option value="">{t('history.allWallets')}</option>
              {/* Everything together, then the cards, and cash last */}
              {[...purses.filter(({ id }) => id !== 'cash'), ...purses.filter(({ id }) => id === 'cash')].map(({ id, name }) => <option key={id} value={id}>{walletName(t, id, name)}</option>)}
            </Select>
          )}
        </div>
      )}

      {first.error && <LoadError code={first.error} onRetry={first.reload} />}
      {!page || unsure ? !first.error && <Skeleton rows={6} />
        : items.length > 0 ? (
          <div data-stale={first.loading || undefined} className="history">
            <TransactionTiles items={items} />
            {more.error && <p className="form-error" role="alert">{errorText(more.error)}</p>}
            {cursor && <Button variant="line" busy={more.busy} busyLabel={`${t('common.loading')}…`} onClick={more.load}>{t('history.more')}</Button>}
          </div>
        ) : filtered ? (
          <div className="empty">
            <h2>{t('history.nothingFound')}</h2>
            <div className="btns">
              {period !== 'all' && hasAny && <Button onClick={() => setPeriod('all')}>{t('history.showAll')}</Button>}
              <Button variant="line" onClick={clear}>{t('history.clearFilters')}</Button>
            </div>
          </div>
        ) : hasAny ? (
          <div className="empty">
            <h2>{t(isIncome ? 'history.monthIncome' : 'history.monthExpense')}</h2>
            <div className="btns">
              <Button data-type={isIncome ? 'income' : 'expense'} onClick={add}>{isIncome ? <ArrowDownLeft size={16} aria-hidden="true" /> : <ArrowUpRight size={16} aria-hidden="true" />}{t(isIncome ? 'overview.addIncome' : 'overview.addExpense')}</Button>
              <Button variant="line" onClick={() => setPeriod('all')}>{t('history.showAll')}</Button>
            </div>
          </div>
        ) : (
          <div className="empty">
            <h2>{t(isIncome ? 'history.emptyIncome' : 'history.emptyExpense')}</h2>
            <p>{t(isIncome ? 'history.emptyIncomeText' : 'history.emptyExpenseText')}</p>
            <Button data-type={isIncome ? 'income' : 'expense'} onClick={add}>{isIncome ? <ArrowDownLeft size={16} aria-hidden="true" /> : <ArrowUpRight size={16} aria-hidden="true" />}{t(isIncome ? 'overview.addIncome' : 'overview.addExpense')}</Button>
          </div>
        )}
    </>
  );
}
