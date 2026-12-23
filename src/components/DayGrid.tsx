import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { addDays, dayGridRange, mondayOf } from '../../shared/dates';
import type { Summary } from '../../shared/types';
import { useI18n } from '../i18n';
import { useFormat } from '../lib/format';
import { Amount } from './ui';

/** One square a day: weeks run left to right, Monday to Sunday downwards. The stronger the colour, the more was spent. */
export function DayGrid({ summary, now }: { summary: Summary; now: string }) {
  const { t } = useI18n();
  const format = useFormat();
  const { view, period, days } = summary;
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const { from, to } = dayGridRange(view, period, now);
  const last = to < now ? to : now;

  const amounts = useMemo(() => new Map(days.map((day) => [day.date, day.amount])), [days]);
  // Ranked, not measured: one rent payment must not make every other day look empty.
  const level = useMemo(() => {
    const sorted = days.map((day) => day.amount).sort((a, b) => a - b);
    return (amount: number) => Math.ceil((sorted.filter((other) => other <= amount).length / sorted.length) * 4);
  }, [days]);

  const start = mondayOf(from);
  const weeks: string[][] = [];
  for (let monday = start; monday <= to; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, day) => addDays(monday, day)));
  }
  const labels = weeks.map((week, index) => {
    const first = week.find((date) => date.endsWith('-01') && date >= from && date <= to);
    if (first) return format.monthShort(first);
    // The first column gets its month too, unless the next name would run into it.
    return index === 0 && !weeks.slice(1, 3).some((next) => next.some((date) => date.endsWith('-01'))) ? format.monthShort(week[6]!) : '';
  });

  const lastWeek = weeks.findIndex((week) => week.includes(last));
  useLayoutEffect(() => {
    // A year does not fit on a phone: open it where the latest days are.
    const box = scroller.current;
    if (box) box.scrollLeft = ((lastWeek + 1) / weeks.length) * box.scrollWidth - box.clientWidth;
  }, [period, lastWeek, weeks.length]);

  const point = (event: PointerEvent) => {
    // A finger keeps its first square as the target, so look at what is under it now.
    const date = (document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null)?.dataset.date;
    if (date) setActive(date);
  };
  const move = (event: KeyboardEvent) => {
    if (event.key === 'Escape') setActive(null);
    const step = { ArrowRight: 7, ArrowLeft: -7, ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = active ? addDays(active, step) : last;
    if (next < from || next > last) return;
    setActive(next);
    scroller.current?.querySelector(`[data-date="${next}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  return (
    <div className="daygrid" data-view={weeks.length > 14 ? 'year' : 'month'}>
      <div className="daygrid__names" aria-hidden="true">
        {weeks[0]!.map((date, index) => <span key={date}>{format.weekday(index)}</span>)}
      </div>
      <div ref={scroller} className="daygrid__scroll" tabIndex={0} role="group" aria-label={t('overview.dayGrid')}
        onPointerMove={point} onPointerDown={point} onKeyDown={move} onBlur={() => setActive(null)}
        onPointerLeave={(event) => event.pointerType === 'mouse' && setActive(null)}>
        <div key={period} className="daygrid__grid" aria-hidden="true" style={{ '--weeks': weeks.length } as object}>
          {labels.map((label, index) => <span key={index} className="daygrid__month" style={{ gridColumn: index + 1 }}>{label}</span>)}
          {weeks.flat().map((date) => {
            if (date < from || date > to) return <i key={date} data-out />;
            if (date > now) return <i key={date} data-future />;
            const amount = amounts.get(date);
            return <i key={date} data-date={date} data-level={amount ? level(amount) : 0} data-active={date === active || undefined} />;
          })}
        </div>
      </div>
      <div className="daygrid__foot">
        <p aria-live="polite">
          {active ? <>{format.day(active)}: <strong><Amount text={format.money(amounts.get(active) ?? 0)} /></strong></> : t('overview.dayHint')}
        </p>
        <p className="daygrid__scale" aria-hidden="true">
          {t('overview.less')} {[0, 1, 2, 3, 4].map((step) => <i key={step} data-level={step} />)} {t('overview.more')}
        </p>
      </div>
    </div>
  );
}
