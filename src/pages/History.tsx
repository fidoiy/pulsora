import { ArrowDownLeft, ArrowUpRight, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { periodOf, periodRange, shiftPeriod } from '../../shared/dates';
import type { Summary, TransactionPage, TransactionType } from '../../shared/types';
import { useEditor } from '../components/Layout';
import { TotalCard } from '../components/tiles';
import { TransactionTiles } from '../components/TransactionTiles';
import { Button, LoadError, Select, Skeleton } from '../components/ui';
import { useI18n } from '../i18n';
import { api, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { today } from '../lib/format';

type Period = 'all' | 'thisMonth' | 'lastMonth' | 'thisYear';

function keyOf(period: Period) {
  const view = period === 'thisYear' || period === 'all' ? 'year' : 'month';
  const key = periodOf(view, today());
  return { view, key: period === 'lastMonth' ? shiftPeriod(view, key, -1) : key } as const;
}

export function History({ type }: { type: TransactionType }) {
  const { t, plural, categoryName, error: errorText } = useI18n();
  const { version, categories, categoryById } = useData();
  const openEditor = useEditor();
  const [period, setPeriod] = useState<Period>('thisMonth');
  const [category, setCategory] = useState('');
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [more, setMore] = useState<{ key: object; items: TransactionPage['items']; cursor: string | null } | null>(null);
  const [moreState, setMoreState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });

  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const own = categories.data?.categories.filter((c) => c.type === type) ?? [];
  const params = new URLSearchParams({ type });
  const { view, key } = keyOf(period);
  const range = period === 'all' ? null : periodRange(view, key);
  if (range) {
    params.set('from', range.from);
    params.set('to', range.to);
  }
  if (category === 'none' || categoryById.has(category)) params.set('category', category);
  if (search) {
    params.set('q', search);
    params.set('matching', own.filter((c) => categoryName(c).toLowerCase().includes(search.toLowerCase())).map((c) => c.id).join(','));
  }
  const path = `/transactions?${params}`;
  const first = useResource<TransactionPage>(path, version);
  const page = first.data;
  const now = today();
  const summary = useResource<Summary>(`/summary?view=${view}&period=${key}&today=${now}`, version);

  // Extra pages belong to one particular first page and are dropped when it is reloaded.
  const extra = page && more?.key === page ? more : null;
  const items = page ? [...page.items, ...(extra?.items ?? [])] : [];
  const cursor = extra ? extra.cursor : page?.nextCursor;
  const narrowed = category !== '' || search !== '';
  const filtered = period !== 'thisMonth' || narrowed;
  // An empty month is not an empty history.
  const hasAny = Boolean(summary.data?.allTime[type]);
  const unsure = page && !page.items.length && !filtered && !summary.data && !summary.error;

  async function loadMore() {
    if (!page || !cursor) return;
    setMoreState({ busy: true, error: null });
    try {
      const next = await api<TransactionPage>(`${path}&cursor=${encodeURIComponent(cursor)}`);
      setMore({ key: page, items: [...(extra?.items ?? []), ...next.items], cursor: next.nextCursor });
      setMoreState({ busy: false, error: null });
    } catch (reason) {
      setMoreState({ busy: false, error: errorCode(reason) });
    }
  }

  const clear = () => {
    setPeriod('thisMonth');
    setCategory('');
    setText('');
    setSearch('');
  };
  const add = () => openEditor({ type });
  const isIncome = type === 'income';
  const Icon = isIncome ? ArrowDownLeft : ArrowUpRight;

  return (
    <>
      <header className="page-head page-head--icon">
        <Icon className="stat__icon" data-tone={type} size={40} strokeWidth={2} aria-hidden="true" />
        <h1>{t(isIncome ? 'history.incomeTitle' : 'history.expenseTitle')}</h1>
      </header>
      {page?.total && page.total.count > 0 && (
        <TotalCard type={type} total={page.total.amount} records={plural('history.records', page.total.count)}
          summary={narrowed || period === 'all' || summary.data?.period !== key ? undefined : summary.data} />
      )}

      {(filtered || hasAny || (page && page.items.length > 0)) && (
        <div className="filters">
          <label className="search">
            <span className="sr-only">{t('history.search')}</span>
            <Search size={18} strokeWidth={1.75} aria-hidden="true" />
            <input type="search" value={text} maxLength={100} placeholder={t('history.search')} onChange={(event) => setText(event.target.value)} />
          </label>
          <Select label={t('history.period')} value={period} onChange={(value) => setPeriod(value as Period)}>
            <option value="thisMonth">{t('history.thisMonth')}</option>
            <option value="lastMonth">{t('history.lastMonth')}</option>
            <option value="thisYear">{t('history.thisYear')}</option>
            <option value="all">{t('history.allTime')}</option>
          </Select>
          <Select label={t('history.category')} value={category} onChange={setCategory}>
            <option value="">{t('history.allCategories')}</option>
            {own.map((c) => <option key={c.id} value={c.id}>{categoryName(c)}</option>)}
            <option value="none">{t('common.uncategorized')}</option>
          </Select>
        </div>
      )}

      {first.error && <LoadError code={first.error} onRetry={first.reload} />}
      {!page || unsure ? !first.error && <Skeleton rows={6} />
        : items.length > 0 ? (
          <div data-stale={first.loading || undefined} className="history">
            <TransactionTiles items={items} />
            {moreState.error && <p className="form-error" role="alert">{errorText(moreState.error)}</p>}
            {cursor && <Button variant="line" busy={moreState.busy} busyLabel={`${t('common.loading')}…`} onClick={loadMore}>{t('history.more')}</Button>}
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
              <Button onClick={add}>{t(isIncome ? 'overview.addIncome' : 'overview.addExpense')}</Button>
              <Button variant="line" onClick={() => setPeriod('all')}>{t('history.showAll')}</Button>
            </div>
          </div>
        ) : (
          <div className="empty">
            <h2>{t(isIncome ? 'history.emptyIncome' : 'history.emptyExpense')}</h2>
            <p>{t(isIncome ? 'history.emptyIncomeText' : 'history.emptyExpenseText')}</p>
            <Button onClick={add}>{t(isIncome ? 'overview.addIncome' : 'overview.addExpense')}</Button>
          </div>
        )}
    </>
  );
}
