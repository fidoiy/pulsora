import { ArrowDown, ArrowDownLeft, ArrowUp, ArrowUpRight, ChartNoAxesColumn, ChevronLeft, ChevronRight, Table2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { periodOf, periodRange, shiftPeriod } from '../../shared/dates';
import type { PeriodView, Summary, TransactionPage, TransactionType } from '../../shared/types';
import { PaceChart, PulseChart } from '../components/charts';
import { CategoryIcon } from '../components/icons';
import { useEditor } from '../components/Layout';
import { TransactionList } from '../components/TransactionList';
import { Button, LoadError, Segmented, Skeleton } from '../components/ui';
import { useI18n } from '../i18n';
import { useData, useResource } from '../lib/data';
import { today, useFormat } from '../lib/format';

function Delta({ now, before, label }: { now: number; before: number; label: (percent: string) => string }) {
  const { t } = useI18n();
  const format = useFormat();
  if (!before) return null;
  const change = (now - before) / before;
  const same = Math.abs(change) < 0.005;
  const Arrow = change > 0 ? ArrowUp : ArrowDown;
  return (
    <p className="delta">
      {!same && <Arrow size={14} strokeWidth={2} aria-hidden="true" />}
      {label(same ? t('overview.unchanged') : `${change > 0 ? '+' : '−'}${format.percent(Math.abs(change))}`)}
    </p>
  );
}

function ChartCard({ title, note, legend, empty, children }: {
  title: string; note: string; legend?: ReactNode; empty: boolean; children: (tableMode: boolean) => ReactNode;
}) {
  const { t } = useI18n();
  const [tableMode, setTableMode] = useState(false);
  return (
    <section className="card chart-card">
      <header className="card__head">
        <div><h2>{title}</h2><p>{note}</p></div>
        {!empty && (
          <button type="button" className="round-btn" aria-label={`${title}: ${t(tableMode ? 'overview.hideTable' : 'overview.showTable')}`}
            onClick={() => setTableMode(!tableMode)}>
            {tableMode ? <ChartNoAxesColumn size={18} strokeWidth={1.75} /> : <Table2 size={18} strokeWidth={1.75} />}
          </button>
        )}
      </header>
      {empty ? <p className="empty-line">{t('overview.emptyChart')}</p> : <>{legend}{children(tableMode)}</>}
    </section>
  );
}

function Breakdown({ summary }: { summary: Summary }) {
  const { t, categoryName } = useI18n();
  const { categoryById } = useData();
  const format = useFormat();
  const [type, setType] = useState<TransactionType>('expense');
  const rows = summary.categories.filter((row) => row.type === type);
  const total = summary.current[type];
  const largest = rows[0]?.amount ?? 1;
  return (
    <section className="card">
      <header className="card__head card__head--wrap">
        <h2>{t('overview.breakdown')}</h2>
        <Segmented label={t('editor.type')} value={type} onChange={setType}
          options={[{ value: 'expense', label: t('common.expenses') }, { value: 'income', label: t('common.income') }]} />
      </header>
      {rows.length === 0 ? (
        <p className="empty-line">{t(type === 'income' ? 'overview.emptyIncome' : 'overview.emptyExpenses')}</p>
      ) : (
        <ul className="breakdown">
          {rows.map((row) => {
            const category = row.categoryId ? categoryById.get(row.categoryId) : undefined;
            return (
              <li key={row.categoryId ?? 'none'} data-color={category?.color ?? 'slate'}>
                <CategoryIcon category={category} />
                <span className="breakdown__name">{category ? categoryName(category) : t('common.uncategorized')}</span>
                <span className="breakdown__amount">{format.money(row.amount)}</span>
                <span className="breakdown__bar"><i style={{ width: `${(row.amount / largest) * 100}%` }} /></span>
                <span className="breakdown__share" aria-label={t('overview.share', { percent: format.percent(row.amount / total) })}>
                  {format.percent(row.amount / total)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function Overview() {
  const { t } = useI18n();
  const format = useFormat();
  const { version } = useData();
  const openEditor = useEditor();
  const now = today();
  const [view, setView] = useState<PeriodView>('month');
  const [period, setPeriod] = useState(() => periodOf('month', now));
  const running = periodOf(view, now);

  const summary = useResource<Summary>(`/summary?view=${view}&period=${period}&today=${now}`, version);

  function changeView(next: PeriodView) {
    setView(next);
    // Stay in the same place: December 2025 opens 2025, and 2025 opens its December (or this month, for this year).
    const month = `${period}-12`;
    setPeriod(next === 'year' ? period.slice(0, 4) : month > periodOf('month', now) ? periodOf('month', now) : month);
  }

  const data = summary.data;
  if (!data) return summary.error ? <LoadError code={summary.error} onRetry={summary.reload} /> : <OverviewSkeleton />;

  const balance = data.allTime.income - data.allTime.expense;
  const isNew = !data.allTime.income && !data.allTime.expense;
  const previousKey = shiftPeriod(view, period, -1);
  return (
    <>
      <h1 className="sr-only">{t('overview.title')}</h1>
      <section className="balance" data-negative={balance < 0 || undefined}>
        <h2>{t('overview.balance')}</h2>
        <p key={balance} className="balance__value" style={{ '--length': format.number(balance).length } as object}>
          {format.number(balance)} <span>{format.currency}</span>
        </p>
        {!isNew && (
          <dl className="balance__totals">
            <div><dt><ArrowDownLeft size={16} strokeWidth={2} aria-hidden="true" />{t('overview.earned')}</dt><dd>{format.money(data.allTime.income)}</dd></div>
            <div><dt><ArrowUpRight size={16} strokeWidth={2} aria-hidden="true" />{t('overview.spent')}</dt><dd>{format.money(data.allTime.expense)}</dd></div>
          </dl>
        )}
      </section>

      {isNew ? (
        <section className="card welcome">
          <h2>{t('overview.welcome')}</h2>
          <p>{t('overview.welcomeText')}</p>
          <div className="btns">
            <Button onClick={() => openEditor({ type: 'expense' })}>{t('overview.addExpense')}</Button>
            <Button variant="line" onClick={() => openEditor({ type: 'income' })}>{t('overview.addIncome')}</Button>
          </div>
        </section>
      ) : (
        <>
          <div className="period">
            <Segmented label={t('overview.view')} value={view} onChange={changeView}
              options={[{ value: 'month', label: t('overview.month') }, { value: 'year', label: t('overview.year') }]} />
            <div className="stepper">
              <button type="button" className="round-btn" aria-label={t('overview.previousPeriod')} disabled={previousKey < (view === 'month' ? '1970-02' : '1971')}
                onClick={() => setPeriod(previousKey)}>
                <ChevronLeft size={18} strokeWidth={1.75} />
              </button>
              <span aria-live="polite">{format.period(view, period)}</span>
              <button type="button" className="round-btn" aria-label={t('overview.nextPeriod')} disabled={period >= running}
                onClick={() => setPeriod(shiftPeriod(view, period, 1))}>
                <ChevronRight size={18} strokeWidth={1.75} />
              </button>
            </div>
            {period !== running && (
              <button type="button" className="link" onClick={() => setPeriod(running)}>{t('overview.currentPeriod')}</button>
            )}
          </div>
          {summary.error && <LoadError code={summary.error} onRetry={summary.reload} />}

          <Report data={data} stale={summary.loading} now={now} />
        </>
      )}
    </>
  );
}

/**
 * Everything about one period. It draws the period the data belongs to, not the one just picked:
 * while the next one is loading, the previous report stays on screen and stays correct.
 */
function Report({ data, stale, now }: { data: Summary; stale: boolean; now: string }) {
  const { t } = useI18n();
  const format = useFormat();
  const { version } = useData();
  const recent = useResource<TransactionPage>('/transactions?limit=6', version);
  const { view, period } = data;
  const running = periodOf(view, now);
  const { income, expense } = data.current;
  const net = income - expense;
  const previousKey = shiftPeriod(view, period, -1);
  const previousName = format.periodShort(view, previousKey, period);
  const range = periodRange(view, period);
  const lastSlot = period === running ? Number(now.slice(view === 'month' ? 8 : 5, view === 'month' ? 10 : 7)) : period < running ? range.slots : 0;
  const deltaLabel = (percent: string) =>
    t(!data.previousIsPartial ? 'overview.deltaMonth' : view === 'month' ? 'overview.deltaPartial' : 'overview.deltaPartialYear', {
      percent, period: previousName,
    });
  const empty = !income && !expense;
  const paceEmpty = !data.series.some((p) => p.expense) && !data.previousSeries.some((p) => p.expense);
  const chart = { view, period, slots: range.slots, format };

  return (
    <div className="grid" data-stale={stale || undefined}>
      <section className="card compare" aria-label={t('overview.incomeVsExpenses')}>
        <div className="compare__figures">
          <div data-tone="income">
            <h2><i className="key key--income" />{t('common.income')}</h2>
            <p className="figure">{format.number(income)} <span>{format.currency}</span></p>
            <Delta now={income} before={data.previous.income} label={deltaLabel} />
          </div>
          <div data-tone="expense">
            <h2><i className="key key--expense" />{t('common.expenses')}</h2>
            <p className="figure">{format.number(expense)} <span>{format.currency}</span></p>
            <Delta now={expense} before={data.previous.expense} label={deltaLabel} />
          </div>
          <div data-tone={net < 0 ? 'over' : 'left'}>
            <h2><i className="key" />{t(net < 0 ? 'overview.netNegative' : 'overview.net')}</h2>
            <p className="figure">{format.number(Math.abs(net))} <span>{format.currency}</span></p>
            <p className="delta">
              {empty
                ? t('overview.emptyPeriod', { period: format.period(view, period) })
                : !income ? t('overview.noIncome')
                : !expense ? t('overview.noExpenses')
                : net < 0 ? t('overview.spentAll')
                : t('overview.spentShare', { percent: format.percent(expense / income) })}
            </p>
          </div>
        </div>
        {!empty && (
          <div className="compare__bars" aria-hidden="true">
            <i className="fill-income" style={{ width: `${(income / Math.max(income, expense)) * 100}%` }} />
            <i className="fill-expense" style={{ width: `${(expense / Math.max(income, expense)) * 100}%` }} />
          </div>
        )}
      </section>

      <ChartCard title={t('overview.pulse')} note={t(view === 'month' ? 'overview.pulseMonth' : 'overview.pulseYear')} empty={empty}
        legend={<p className="legend"><span><i className="key key--income" />{t('common.income')}</span><span><i className="key key--expense" />{t('common.expenses')}</span></p>}>
        {(tableMode) => <PulseChart {...chart} series={data.series} tableMode={tableMode} />}
      </ChartCard>

      <ChartCard title={t('overview.pace')} note={t('overview.paceNote', { period: previousName })} empty={paceEmpty}
        legend={
          <p className="legend">
            <span><i className="key key--ink" />{format.period(view, period)}</span>
            <span><i className="key key--faint" />{format.period(view, previousKey)}</span>
          </p>
        }>
        {(tableMode) => (
          <PaceChart {...chart} series={data.series} previous={data.previousSeries} previousSlots={periodRange(view, previousKey).slots}
            previousName={format.period(view, previousKey)} currentName={format.period(view, period)} lastSlot={lastSlot} tableMode={tableMode} />
        )}
      </ChartCard>

      <Breakdown summary={data} />

      <section className="card">
        <header className="card__head card__head--wrap">
          <h2>{t('overview.recent')}</h2>
          <span className="links">
            <Link href="/income" className="link">{t('overview.allIncome')}</Link>
            <Link href="/expenses" className="link">{t('overview.allExpenses')}</Link>
          </span>
        </header>
        {recent.data ? <TransactionList items={recent.data.items} />
          : recent.error ? <LoadError code={recent.error} onRetry={recent.reload} />
          : <Skeleton />}
      </section>
    </div>
  );
}

const OverviewSkeleton = () => <div className="page-skeleton"><Skeleton rows={6} /></div>;
