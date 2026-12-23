import type { ReactNode } from 'react';
import { daysBetween, periodRange, shiftPeriod } from '../../shared/dates';
import type { Summary, TransactionType } from '../../shared/types';
import { useI18n } from '../i18n';
import { useData } from '../lib/data';
import { useFormat } from '../lib/format';
import { Amount } from './ui';

/** The last day or month of the period that has already begun. */
export function lastSlotOf({ view, period }: Summary, now: string) {
  const { from, to, slots } = periodRange(view, period);
  if (now < from) return 0;
  if (now >= to) return slots;
  return view === 'year' ? Number(now.slice(5, 7)) : daysBetween(from, now) + 1;
}

/** The change against the previous period, or nothing when it is too small to mention. */
export function useChange(data: Summary) {
  const { t } = useI18n();
  const format = useFormat();
  const { view, period } = data;
  const previousName = format.periodShort(view, shiftPeriod(view, period, -1), period);
  const deltaLabel = (percent: string) =>
    t(!data.previousIsPartial ? 'overview.deltaMonth' : view === 'year' ? 'overview.deltaPartialYear' : 'overview.deltaPartial', {
      percent, period: previousName,
    });
  return (type: TransactionType) => {
    const before = data.previous[type];
    const share = before ? (data.current[type] - before) / before : 0;
    if (Math.abs(share) < 0.005) return null;
    const size = format.percent(Math.abs(share));
    return { size, previousName, up: share > 0, text: deltaLabel(`${share > 0 ? '+' : '−'}${size}`), good: share > 0 === (type === 'income') };
  };
}

/** One number in three short lines: what it is, how much, and one detail. */
export function Stat({ icon, label, value, tone, wide, aside, children }: {
  icon: ReactNode; label: string; value: number; tone?: TransactionType; wide?: boolean; aside?: ReactNode; children?: ReactNode;
}) {
  const format = useFormat();
  const text = format.number(value);
  return (
    <section className="stat" data-wide={wide} style={{ '--length': text.length } as object}>
      <h2>{icon}<span>{label}</span></h2>
      {aside && <p className="stat__aside">{aside}</p>}
      <p className="figure" data-type={tone}><Amount count={`stat-${tone ?? 'left'}`} text={text} /> <span>{format.currency}</span></p>
      <div className="stat__note">{children}</div>
    </section>
  );
}

/** The top of the Income and Expenses pages: the total, and the three largest categories of the same period. */
export function TotalCard({ type, total, records, summary }: { type: TransactionType; total: number; records: string; summary?: Summary }) {
  const { t, categoryName } = useI18n();
  const { categoryById } = useData();
  const format = useFormat();
  const text = format.number(total);
  const rows = summary?.categories.filter((row) => row.type === type).sort((a, b) => b.amount - a.amount).slice(0, 3) ?? [];
  return (
    <section className="card total">
      <div className="total__text page-head__total" style={{ '--length': text.length } as object}>
        <p>{t('history.total')}</p>
        <p className="figure"><Amount count={`total-${type}`} text={text} /> <span>{format.currency}</span></p>
        <p>{records}</p>
      </div>
      {rows.length > 0 && (
        <ul key={summary!.period} className="tops" aria-label={t('overview.breakdown')}>
          {rows.map((row) => {
            const category = row.categoryId ? categoryById.get(row.categoryId) : undefined;
            return (
              <li key={row.categoryId ?? 'none'} data-color={category?.color ?? 'slate'}>
                <span className="tops__name">{category ? categoryName(category) : t('common.uncategorized')}</span>
                <span className="tops__bar" aria-hidden="true"><i style={{ width: `${(row.amount / rows[0]!.amount) * 100}%` }} /></span>
                <span className="tops__amount" aria-hidden="true">{format.compact(row.amount)}</span>
                <span className="sr-only">{format.money(row.amount)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
