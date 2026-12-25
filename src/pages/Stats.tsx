import { FileDown, Wallet } from 'lucide-react';
import { useState } from 'react';
import { ExpenseIcon, IncomeIcon, StatsIcon } from '../components/icons';
import { NEEDS } from '../../shared/categories';
import { addDays, dayGridRange, daysBetween, periodOf, periodRange, rangeKey, shiftPeriod } from '../../shared/dates';
import type { PeriodView, Summary, TransactionType } from '../../shared/types';
import { Columns, Line, type Column } from '../components/charts';
import { PeriodPicker } from '../components/DateField';
import { DayGrid } from '../components/DayGrid';
import { NEED_COLORS, NeedIcon } from '../components/NeedPicker';
import { ExportSheet, type FileKind } from '../components/ExportSheet';
import { lastSlotOf, Stat, useChange } from '../components/tiles';
import { Amount, Count, LoadError, Segmented, Skeleton, Trend } from '../components/ui';
import { useI18n } from '../i18n';
import { useData, useResource } from '../lib/data';
import { isBalanceHidden } from '../lib/hiddenBalance';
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
      icon={<Wallet className="stat__icon" data-tone="left" size={20} aria-hidden="true" />}>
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

/** Expenses by how much they were needed. What has no group is shown only when there is any. */
function useNeeds(data: Summary) {
  const { t } = useI18n();
  const sums = { must: 0, need: 0, want: 0, none: 0 };
  for (const { need, amount } of data.needs) sums[need ?? 'none'] += amount;
  return ([...NEEDS, 'none'] as const).filter((key) => key !== 'none' || sums.none).map((key) => ({ key, name: t(`needs.${key}`), amount: sums[key] }));
}

function Needs({ data }: { data: Summary }) {
  const { t } = useI18n();
  const format = useFormat();
  const needs = useNeeds(data);
  const total = data.current.expense;
  return (
    <section className="needs">
      <h2 className="sr-only">{t('needs.title')}</h2>
      {/* The longest sum sets the size of all of them. */}
      <ul style={{ '--length': Math.max(...needs.map(({ amount }) => format.money(amount).length)), '--digits': Math.max(...needs.map(({ amount }) => format.number(amount).length)) } as object}>
        {needs.map(({ key, name, amount }) => (
          <li key={key} className="card" data-color={NEED_COLORS[key]}>
            <span className="needs__name"><NeedIcon need={key} />{name}</span>
            <strong>{format.percent(amount / total)}</strong>
            <span key={data.period} className="split" aria-hidden="true"><i style={{ width: `${(amount / total) * 100}%` }} /></span>
            <small><Amount text={format.number(amount)} /> <span>{format.unit}</span></small>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** How many columns a month or picked dates get */
const COLUMNS = 7;

/** The columns of a period: a year in its months, a month among its neighbours, picked dates in equal parts. Undefined while the months load. */
function usePaceColumns(data: Summary, now: string): { columns: Column[]; lit: number } | undefined {
  const format = useFormat();
  const { version } = useData();
  const { view, period, series } = data;
  // Months stand in sevens counted back from this one, so opening one of them does not move the others.
  const ago = (Number(now.slice(0, 4)) - Number(period.slice(0, 4))) * 12 + Number(now.slice(5, 7)) - Number(period.slice(5, 7));
  const months = view === 'month' ? Array.from({ length: COLUMNS }, (_, i) => shiftPeriod('month', now.slice(0, 7), i + 1 - COLUMNS * (Math.floor(ago / COLUMNS) + 1))) : [];
  const [first, second] = [...new Set(months.map((month) => month.slice(0, 4)))];
  const path = (year?: string) => (year ? `/summary?view=year&period=${year}&today=${now}` : null);
  const years = [useResource<Summary>(path(first), version).data, useResource<Summary>(path(second), version).data];

  const top = (columns: Column[]) => columns.reduce((best, column, i) => (column.amount > columns[best]!.amount ? i : best), 0);
  if (view === 'month') {
    const yearOf = (month: string) => years.find((year) => year?.view === 'year' && year.period === month.slice(0, 4));
    if (!months.every(yearOf)) return undefined;
    const columns = months.map((month) => {
      const slot = Number(month.slice(5));
      const amount = month === period ? data.current.expense : yearOf(month)!.series.find((point) => point.slot === slot)?.expense ?? 0;
      return {
        label: format.period('month', month), tick: format.slotTick('year', month.slice(0, 4), slot), amount,
        opens: amount > 0 && month !== period ? month : undefined,
      };
    });
    return { columns, lit: months.indexOf(period) };
  }
  const { from, slots } = periodRange(view, period);
  if (view === 'year') {
    const columns = Array.from({ length: slots }, (_, i) => {
      const amount = series.find((point) => point.slot === i + 1)?.expense ?? 0;
      const month = shiftPeriod('month', `${period}-01`, i);
      return { label: format.slot('year', period, i + 1), tick: format.slotTick('year', period, i + 1), amount, opens: amount > 0 && month <= now.slice(0, 7) ? month : undefined };
    });
    // This year lights this month, a year that is over its most expensive one.
    return { columns, lit: now.startsWith(period) ? Number(now.slice(5, 7)) - 1 : top(columns) };
  }
  const size = Math.ceil(slots / COLUMNS);
  const columns = Array.from({ length: Math.ceil(slots / size) }, (_, i) => {
    const [start, end] = [i * size + 1, Math.min(slots, (i + 1) * size)];
    return {
      label: size === 1 ? format.slot(view, period, start) : format.periodShort('range', rangeKey(addDays(from, start - 1), addDays(from, end - 1)), period), tick: format.slotTick(view, period, start),
      amount: series.reduce((sum, point) => (point.slot >= start && point.slot <= end ? sum + point.expense : sum), 0),
    };
  });
  return { columns, lit: top(columns) };
}

/** What was spent, whether it is more or less than before, and the columns to see it against. */
function Pace({ data, now, onOpen }: { data: Summary; now: string; onOpen: (month: string) => void }) {
  const { t } = useI18n();
  const format = useFormat();
  const { view, period, previousIsPartial } = data;
  const [spent, before] = [data.current.expense, data.previous.expense];
  const previousName = format.periodShort(view, shiftPeriod(view, period, -1), period);
  const share = before ? (spent - before) / before : 0;
  const same = Math.abs(share) < 0.005;
  const lastSlot = lastSlotOf(data, now);
  const chart = usePaceColumns(data, now);
  const words = { percent: format.percent(Math.abs(share)), period: previousIsPartial ? t('overview.sameDays', { period: previousName }) : previousName };
  const compared = t(same ? 'overview.paceSame' : share > 0 ? 'overview.paceMore' : 'overview.paceLess', words);
  // The corner holds the period; between two dates it is free, so the answer stands there.
  const answer = before > 0 && (
    <p className="pace__answer">
      {!same && <Trend up={share > 0} good={share < 0}>{null}</Trend>}
      {/* In Uzbek the sentence begins with the period, whose name is a small letter. */}
      <span>{compared.charAt(0).toUpperCase() + compared.slice(1)}</span>
    </p>
  );

  return (
    <section className="card pace">
      <header className="pace__head">
        <h2>{t('overview.pace')}</h2>
        {view === 'range' ? answer : <span className="pace__period">{view === 'month' ? format.monthBrief(period) : period}</span>}
      </header>
      {spent + before === 0 ? <p className="empty-line">{t('overview.emptyChart')}</p> : (
        <>
          <p className="pace__sum" style={{ '--length': format.money(spent).length } as object}><Count id="pace" text={format.number(spent)} /> <small>{format.unit}</small></p>
          {view !== 'range' && answer}
          {chart ? <Columns key={view === 'month' ? chart.columns[0]!.label : period} label={t('overview.pace')} name={t('nav.expenses')} columns={chart.columns} lit={chart.lit} format={format} onOpen={onOpen} /> : <div className="chart" />}
          <p className="pace__average"><Amount text={t(view === 'year' ? 'overview.averageMonth' : 'overview.averageDay', { sum: `${format.rounded(lastSlot ? spent / lastSlot : 0)}\u00a0${format.unit}` })} /></p>
        </>
      )}
    </section>
  );
}

/**
 * How much money there was day by day, counted back from what the wallets hold now. It begins with the first record.
 * Whoever covered the balance on the first page does not want it here either.
 */
function Balance({ data, now }: { data: Summary; now: string }) {
  const { t } = useI18n();
  const format = useFormat();
  const wallets = useData().wallets.data?.wallets;
  const [picked, setPicked] = useState<number | null>(null);
  const { view, period, since, series, current, after } = data;
  const { from } = periodRange(view, period);
  const first = !since || since <= from ? 1 : view === 'year' ? Number(since.slice(5, 7)) : daysBetween(from, since) + 1;
  const last = lastSlotOf(data, now);
  if (!wallets || !since || last < first || isBalanceHidden()) return null;

  const net = new Map(series.map(({ slot, income, expense }) => [slot, income - expense]));
  const end = wallets.reduce((sum, { balance }) => sum + balance, 0) - (after.income - after.expense);
  // A record dated tomorrow, from a place where that day has come, lies past the last slot and belongs to the end.
  let amount = end - (current.income - current.expense);
  const points = [{ label: '', tick: '', amount }];
  for (let slot = first; slot <= last; slot++) {
    amount += net.get(slot) ?? 0;
    points.push({ label: format.slot(view, period, slot), tick: view === 'year' ? format.slotTick(view, period, slot) : format.shortDay(addDays(from, slot - 1)), amount });
  }
  // A picked day takes the place of the last one, and its change that of the whole period. A shorter period may have come meanwhile.
  const active = picked !== null && picked < points.length ? picked : null;
  const shown = points[active ?? points.length - 1]!;
  const change = shown.amount - points[active === null ? 0 : active - 1]!.amount;
  // Like the balance on the first page: from a million on "25.78 Mln", and the exact sum under it.
  const large = format.large(shown.amount);
  const number = large ? `${shown.amount < 0 ? '−' : ''}${large.number}` : format.number(shown.amount);
  const largeChange = format.large(change);
  const sign = change > 0 ? '+' : '−';
  return (
    <section className="card pace balance-card">
      <header>
        <h2>{t('overview.balance')}</h2>
        {change !== 0 && (
          <Trend up={change > 0} good={change > 0}><span>{largeChange ? `${sign}${largeChange.number}\u00a0${largeChange.word}` : <Amount text={format.money(Math.abs(change), sign)} />}</span></Trend>
        )}
      </header>
      <div aria-live={active === null ? undefined : 'polite'}>
        <p className="pace__sum" style={{ '--length': large ? 12 : format.money(shown.amount).length } as object}>{active === null ? <Count id="balance-line" text={number} /> : number} <small>{large?.word ?? format.unit}</small></p>
        <p className="balance-card__day">{large && <><Amount text={format.money(shown.amount)} /> · </>}{shown.label}</p>
      </div>
      <Line key={`${view}${period}`} label={t('overview.balanceLine')} points={points} format={format} active={active} onPick={setPicked} />
    </section>
  );
}

/** Saves the report on the screen as a file. */
function SaveStats({ data }: { data: Summary }) {
  const { t, categoryName } = useI18n();
  const { categoryById } = useData();
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const needs = useNeeds(data).map(({ name, amount }): [string, number] => [name, amount]);
  const { view, period, current, series } = data;

  async function make(kind: FileKind) {
    const { statsExcel, statsReport } = await import('../lib/report');
    const named = (type: TransactionType) => data.categories.filter((row) => row.type === type).sort((a, b) => b.amount - a.amount)
      .map((row): [string, number] => [row.categoryId && categoryById.has(row.categoryId) ? categoryName(categoryById.get(row.categoryId)!) : t('common.uncategorized'), row.amount]);
    const report = {
      title: t('nav.stats'), subtitle: format.period(view, period), current,
      needs: current.expense ? needs : [],
      categories: { income: named('income'), expense: named('expense') },
      rows: series.map(({ slot, income, expense }) => ({
        name: format.slot(view, period, slot), date: view === 'year' ? null : addDays(periodRange(view, period).from, slot - 1), income, expense,
      })),
      words: {
        income: t('nav.income'), expense: t('nav.expenses'), net: t('overview.net'), slot: t(view === 'year' ? 'overview.month' : 'editor.date'),
        category: t('history.category'), amount: t('editor.amount'), currency: t('wallet.currency'), total: t('history.total'), needs: t('needs.title'),
      },
    };
    return { blob: kind === 'pdf' ? await statsReport(report, format) : statsExcel(report, format), name: `pulsora-stats-${period}` };
  }
  return (
    <>
      <button type="button" className="filters__save" aria-label={t('export.open')} title={t('export.open')} onClick={() => setOpen(true)}>
        <FileDown size={20} aria-hidden="true" />
      </button>
      {open && <ExportSheet title={t('export.stats')} about={format.period(view, period)} make={make} onClose={() => setOpen(false)} />}
    </>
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

  function openMonth(month: string) {
    setView('month');
    setPeriod(month);
  }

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
        <StatsIcon className="stat__icon" data-tone="stats" size={40} aria-hidden="true" />
        <h1>{t('nav.stats')}</h1>
      </header>
      <div className="period">
        <Segmented label={t('overview.view')} value={view} onChange={changeView}
          options={[{ value: 'month', label: t('overview.month') }, { value: 'year', label: t('overview.year') }, { value: 'range', label: t('overview.range') }]} />
        {period !== running && (
          <button type="button" className="link" onClick={() => setPeriod(running)}>{t('overview.currentPeriod')}</button>
        )}
        <PeriodPicker key={view} mode={view} value={period} since={summary.data?.since ?? now} max={now} onChange={setPeriod} />
        {summary.data && (summary.data.current.income > 0 || summary.data.current.expense > 0) && <SaveStats data={summary.data} />}
      </div>
      {summary.error && <LoadError code={summary.error} onRetry={summary.reload} />}
      {summary.data ? <Report data={summary.data} stale={summary.loading} now={now} onOpen={openMonth} /> : !summary.error && <Skeleton rows={6} />}
    </>
  );
}

/**
 * Everything about one period. It draws the period the data belongs to, not the one just picked:
 * while the next one is loading, the previous report stays on screen and stays correct.
 */
function Report({ data, stale, now, onOpen }: { data: Summary; stale: boolean; now: string; onOpen: (month: string) => void }) {
  const { t } = useI18n();
  const { view, period } = data;
  const change = useChange(data);
  const { expense } = data.current;
  const grid = dayGridRange(view, period, now);
  // More than 13 weeks of squares need the whole width.
  const wide = daysBetween(grid.from, grid.to) > 97;

  return (
    <div className="grid" data-stale={stale || undefined}>
      <div className="stats">
        {(['income', 'expense'] as const).map((type) => {
          const Icon = type === 'income' ? IncomeIcon : ExpenseIcon;
          const difference = change(type);
          return (
            <Stat key={type} label={t(type === 'income' ? 'nav.income' : 'nav.expenses')} value={data.current[type]} tone={type}
              icon={<Icon className="stat__icon" data-tone={type} size={20} aria-hidden="true" />}>
              {difference && <Trend up={difference.up} good={difference.good}><span aria-hidden="true"><Count id={`change-${type}`} text={difference.size} /></span><span className="sr-only">{difference.text}</span></Trend>}
            </Stat>
          );
        })}
        <Split summary={data} />
      </div>

      {expense > 0 && (
        <section className="card rhythm" data-view={wide ? 'year' : 'month'}>
          <h2>{t('overview.rhythm')}</h2>
          <DayGrid summary={data} now={now} />
        </section>
      )}

      {expense > 0 && <Needs data={data} />}

      <Balance data={data} now={now} />

      <Pace data={data} now={now} onOpen={onOpen} />
    </div>
  );
}
