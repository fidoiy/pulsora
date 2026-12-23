import { ArrowDownLeft, ArrowUpRight, ChartNoAxesColumn, Wallet } from 'lucide-react';
import { useState } from 'react';
import { addDays, dayGridRange, daysBetween, periodOf, periodRange, rangeKey, shiftPeriod } from '../../shared/dates';
import type { PeriodView, Summary } from '../../shared/types';
import { PaceChart } from '../components/charts';
import { PeriodPicker } from '../components/DateField';
import { DayGrid } from '../components/DayGrid';
import { lastSlotOf, Stat, useChange } from '../components/tiles';
import { Count, LoadError, Segmented, Skeleton, Trend } from '../components/ui';
import { useI18n } from '../i18n';
import { useData, useResource } from '../lib/data';
import { today, useFormat } from '../lib/format';

/** What became of the income: a bar with the largest categories, the rest of the spending, then what is left. */
function Split({ summary }: { summary: Summary }) {
  const { t, categoryName } = useI18n();
  const { categoryById } = useData();
  const format = useFormat();
  const { income, expense } = summary.current;
  const net = income - expense;
  // Without enough income the bar shows the spending alone.
  const whole = Math.max(income, expense);
  const spent = summary.categories.filter((row) => row.type === 'expense').sort((a, b) => b.amount - a.amount);
  // Three names and the rest; a fourth category is shown by name when it is the only one left.
  const named = spent.slice(0, spent.length === 4 ? 4 : 3);
  const rest = expense - named.reduce((sum, row) => sum + row.amount, 0);
  const parts = named.map((row) => {
    const category = row.categoryId ? categoryById.get(row.categoryId) : undefined;
    return { key: row.categoryId ?? 'none', color: category?.color ?? 'slate', name: category ? categoryName(category) : t('common.uncategorized'), amount: row.amount };
  });
  if (rest > 0) parts.push({ key: 'rest', color: 'slate', name: t('overview.rest'), amount: rest });
  return (
    <Stat wide label={t(net < 0 ? 'overview.netNegative' : 'overview.net')} value={Math.abs(net)}
      aside={net > 0 && <><i aria-hidden="true" />{t('overview.leftShare', { percent: format.percent(net / income) })}</>}
      icon={<Wallet className="stat__icon" data-tone="left" size={20} strokeWidth={1.75} aria-hidden="true" />}>
      {parts.length > 0 && (
        <>
          <span key={summary.period} className="split" aria-hidden="true">
            {parts.map((part) => <i key={part.key} data-color={part.color} style={{ flexGrow: part.amount / whole }} />)}
            {net > 0 && <i className="split__left" style={{ flexGrow: net / whole }} />}
          </span>
          <span className="split__names">
            {parts.map((part) => (
              <span key={part.key}><i data-color={part.color} aria-hidden="true" /><span>{part.name}</span> <b>{format.percent(part.amount / whole)}</b></span>
            ))}
          </span>
        </>
      )}
    </Stat>
  );
}

export function Stats() {
  const { t } = useI18n();
  const { version } = useData();
  const now = today();
  const [view, setView] = useState<PeriodView>('month');
  const [period, setPeriod] = useState(() => periodOf('month', now));
  const shown = periodRange(view, period);
  // For picked dates "now" means as many days, ending today.
  const running = view === 'range' ? rangeKey(addDays(now, 1 - shown.slots), now) : periodOf(view, now);
  const summary = useResource<Summary>(`/summary?view=${view}&period=${period}&today=${now}`, version);

  function changeView(next: PeriodView) {
    setView(next);
    // Stay in the same place: December 2025 opens 2025, and 2025 opens its December (or this month, for this year).
    const end = shown.to < now ? shown.to : now;
    // Picked dates start with the last 30 days, unless an earlier period is open.
    setPeriod(next === 'range' ? rangeKey(period === running ? addDays(now, -29) : shown.from, end) : periodOf(next, end));
  }

  return (
    <>
      <header className="page-head page-head--icon">
        <ChartNoAxesColumn className="stat__icon" data-tone="stats" size={40} strokeWidth={2} aria-hidden="true" />
        <h1>{t('nav.stats')}</h1>
      </header>
      <div className="period">
        <Segmented label={t('overview.view')} value={view} onChange={changeView}
          options={[{ value: 'month', label: t('overview.month') }, { value: 'year', label: t('overview.year') }, { value: 'range', label: t('overview.range') }]} />
        {period !== running && (
          <button type="button" className="link" onClick={() => setPeriod(running)}>{t('overview.currentPeriod')}</button>
        )}
        <PeriodPicker key={view} mode={view} value={period} since={summary.data?.since ?? now} max={now} onChange={setPeriod} />
      </div>
      {summary.error && <LoadError code={summary.error} onRetry={summary.reload} />}
      {summary.data ? <Report data={summary.data} stale={summary.loading} now={now} /> : !summary.error && <Skeleton rows={6} />}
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
  const { view, period } = data;
  const change = useChange(data);
  const { expense } = data.current;
  const previousKey = shiftPeriod(view, period, -1);
  const range = periodRange(view, period);
  const lastSlot = lastSlotOf(data, now);
  const spent = change('expense');
  const grid = dayGridRange(view, period, now);
  // More than 13 weeks of squares need the whole width.
  const wide = daysBetween(grid.from, grid.to) > 97;
  const paceEmpty = !data.series.some((p) => p.expense) && !data.previousSeries.some((p) => p.expense);
  const chart = { view, period, slots: range.slots, format };

  return (
    <div className="grid" data-stale={stale || undefined}>
      <div className="stats">
        {(['income', 'expense'] as const).map((type) => {
          const Icon = type === 'income' ? ArrowDownLeft : ArrowUpRight;
          const difference = change(type);
          return (
            <Stat key={type} label={t(type === 'income' ? 'common.income' : 'common.expenses')} value={data.current[type]} tone={type}
              icon={<Icon className="stat__icon" data-tone={type} size={20} strokeWidth={2} aria-hidden="true" />}>
              {difference && <Trend up={difference.up} good={difference.good}><span aria-hidden="true"><Count id={`change-${type}`} text={difference.size} /></span><span className="sr-only">{difference.text}</span></Trend>}
            </Stat>
          );
        })}
        <Split summary={data} />
      </div>

      <section className="card pace">
        <div className="pace__text">
          <h2>{t('overview.pace')}</h2>
          <p className="figure"><Count id="pace" text={format.rounded(lastSlot ? expense / lastSlot : 0)} /> <span>{format.unit}</span> <small>{t(view === 'year' ? 'overview.averageMonth' : 'overview.averageDay')}</small></p>
          {spent && (
            <p className="pace__change">
              <span className="sr-only">{spent.text}</span>
              <span aria-hidden="true"><Trend up={spent.up} good={spent.good}><Count id="change-pace" text={spent.size} /></Trend></span>
              <span aria-hidden="true">{t('overview.versus', { period: spent.previousName })}</span>
            </p>
          )}
        </div>
        {paceEmpty ? <p className="empty-line">{t('overview.emptyChart')}</p> : (
          <PaceChart {...chart} series={data.series} previous={data.previousSeries} previousSlots={periodRange(view, previousKey).slots}
            previousName={format.period(view, previousKey)} currentName={format.period(view, period)} lastSlot={lastSlot} />
        )}
        {!paceEmpty && (
          <p className="legend">
            <span><i className="key key--ink" />{format.period(view, period)}</span>
            <span><i className="key key--faint" />{format.period(view, previousKey)}</span>
          </p>
        )}
      </section>

      {expense > 0 && (
        <section className="card rhythm" data-view={wide ? 'year' : 'month'}>
          <h2>{t('overview.rhythm')}</h2>
          <DayGrid summary={data} now={now} />
        </section>
      )}
    </div>
  );
}
