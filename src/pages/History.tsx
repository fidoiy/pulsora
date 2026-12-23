import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { periodOf, periodRange, shiftPeriod } from '../../shared/dates';
import type { TransactionPage, TransactionType } from '../../shared/types';
import { useEditor } from '../components/Layout';
import { TransactionList } from '../components/TransactionList';
import { Button, LoadError, Select, Skeleton } from '../components/ui';
import { useI18n } from '../i18n';
import { api, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { today, useFormat } from '../lib/format';

type Period = 'all' | 'thisMonth' | 'lastMonth' | 'thisYear';

function rangeOf(period: Period) {
  if (period === 'all') return null;
  const view = period === 'thisYear' ? 'year' : 'month';
  const key = periodOf(view, today());
  return periodRange(view, period === 'lastMonth' ? shiftPeriod(view, key, -1) : key);
}

export function History({ type }: { type: TransactionType }) {
  const { t, plural, categoryName, error: errorText } = useI18n();
  const format = useFormat();
  const { version, categories, categoryById } = useData();
  const openEditor = useEditor();
  const [period, setPeriod] = useState<Period>('all');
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
  const range = rangeOf(period);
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

  // Extra pages belong to one particular first page and are dropped when it is reloaded.
  const extra = page && more?.key === page ? more : null;
  const items = page ? [...page.items, ...(extra?.items ?? [])] : [];
  const cursor = extra ? extra.cursor : page?.nextCursor;
  const filtered = period !== 'all' || category !== '' || search !== '';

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
    setPeriod('all');
    setCategory('');
    setText('');
    setSearch('');
  };
  const add = () => openEditor({ type });
  const isIncome = type === 'income';

  return (
    <>
      <header className="page-head" data-type={type}>
        <h1>{t(isIncome ? 'history.incomeTitle' : 'history.expenseTitle')}</h1>
        {page?.total && page.total.count > 0 && (
          <p className="page-head__total">
            <strong>{format.money(page.total.amount)}</strong>
            <span>{plural('history.records', page.total.count)}</span>
          </p>
        )}
      </header>

      {(filtered || (page && page.items.length > 0)) && (
        <div className="filters">
          <label className="search">
            <span className="sr-only">{t('history.search')}</span>
            <Search size={18} strokeWidth={1.75} aria-hidden="true" />
            <input type="search" value={text} maxLength={100} placeholder={t('history.search')} onChange={(event) => setText(event.target.value)} />
          </label>
          <Select label={t('history.period')} value={period} onChange={(value) => setPeriod(value as Period)}>
            <option value="all">{t('history.allTime')}</option>
            <option value="thisMonth">{t('history.thisMonth')}</option>
            <option value="lastMonth">{t('history.lastMonth')}</option>
            <option value="thisYear">{t('history.thisYear')}</option>
          </Select>
          <Select label={t('history.category')} value={category} onChange={setCategory}>
            <option value="">{t('history.allCategories')}</option>
            {own.map((c) => <option key={c.id} value={c.id}>{categoryName(c)}</option>)}
            <option value="none">{t('common.uncategorized')}</option>
          </Select>
        </div>
      )}

      {first.error && <LoadError code={first.error} onRetry={first.reload} />}
      {!page ? !first.error && <Skeleton rows={6} />
        : items.length > 0 ? (
          <div data-stale={first.loading || undefined} className="history">
            <TransactionList items={items} dayTotals heading="h2" />
            {moreState.error && <p className="form-error" role="alert">{errorText(moreState.error)}</p>}
            {cursor && <Button variant="line" busy={moreState.busy} busyLabel={`${t('common.loading')}…`} onClick={loadMore}>{t('history.more')}</Button>}
          </div>
        ) : filtered ? (
          <div className="empty">
            <h2>{t('history.nothingFound')}</h2>
            <Button variant="line" onClick={clear}>{t('history.clearFilters')}</Button>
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
