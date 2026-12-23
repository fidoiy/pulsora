import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { PeriodView, SeriesPoint } from '../../shared/types';
import { useI18n } from '../i18n';
import type { Format } from '../lib/format';

const HEIGHT = 240;
const LEFT = 48;
const AXIS = 28;

interface Column {
  label: string;
  tick: string;
  values: { name: string; amount: number; tone: 'income' | 'expense' | 'ink' | 'faint' }[];
}

/** A round step so that at most `count` steps cover the maximum: 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(max: number, count: number): number {
  if (max <= 0) return 1;
  const raw = max / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
}

/** What both charts share: size, axis labels, the hovered column with its tooltip, keyboard and a table for screen readers. */
function ChartFrame({
  label, columns, x, format, tableMode, children,
}: {
  label: string;
  columns: Column[];
  x: (index: number, width: number) => number;
  format: Format;
  tableMode: boolean;
  children: (width: number, active: number | null) => ReactNode;
}) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry!.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [tableMode]);

  const point = (event: PointerEvent) => {
    const position = event.clientX - box.current!.getBoundingClientRect().left;
    let nearest = 0;
    columns.forEach((_, i) => {
      if (Math.abs(x(i, width) - position) < Math.abs(x(nearest, width) - position)) nearest = i;
    });
    setActive(nearest);
  };
  const move = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (event.key === 'Escape') setActive(null);
    if (!step) return;
    event.preventDefault();
    setActive((index) => Math.min(columns.length - 1, Math.max(0, index === null ? (step > 0 ? 0 : columns.length - 1) : index + step)));
  };

  if (tableMode) {
    return (
      <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
        <table className="table">
          <thead><tr><th scope="col">{t('editor.date')}</th>{columns[0]?.values.map((v) => <th key={v.name} scope="col">{v.name}</th>)}</tr></thead>
          <tbody>
            {columns.filter((column) => column.values.some((v) => v.amount)).map((column) => (
              <tr key={column.label}>
                <th scope="row">{column.label}</th>
                {columns[0]!.values.map((v) => {
                  const value = column.values.find((own) => own.name === v.name);
                  return <td key={v.name}>{value ? format.number(value.amount) : '–'}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const shown = active === null ? undefined : columns[active];
  const every = Math.ceil(columns.length / Math.max(1, Math.floor((width - LEFT) / 36)));
  return (
    <div
      ref={box}
      className="chart"
      role="group"
      aria-label={label}
      tabIndex={0}
      onPointerMove={point}
      onPointerDown={point}
      onPointerLeave={() => setActive(null)}
      onKeyDown={move}
      onBlur={() => setActive(null)}
    >
      {width > 0 && (
        <svg width={width} height={HEIGHT + AXIS} aria-hidden="true">
          {children(width, active)}
          {columns.map((column, i) =>
            i % every === 0 && (
              <text key={i} x={x(i, width)} y={HEIGHT + AXIS - 6} textAnchor="middle" className="chart__tick">{column.tick}</text>
            ),
          )}
        </svg>
      )}
      <div aria-live="polite">
        {shown && (
          <div className="tooltip" style={{ left: Math.min(Math.max(x(active!, width), 92), width - 92) }}>
            <p>{shown.label}</p>
            {shown.values.map((value) => (
              <p key={value.name} className="tooltip__row" data-tone={value.tone}>
                <strong>{format.money(value.amount)}</strong> <span>{value.name}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface ChartProps {
  view: PeriodView;
  period: string;
  slots: number;
  format: Format;
  tableMode: boolean;
}

const bySlot = (points: SeriesPoint[]) => new Map(points.map((p) => [p.slot, p]));

/** Income rises from the middle line and expenses hang below it, on one scale. */
export function PulseChart({ view, period, slots, series, format, tableMode }: ChartProps & { series: SeriesPoint[] }) {
  const { t } = useI18n();
  // A year has 12 months. A month is shown by weeks: next to a salary, single days would be too small to compare.
  const size = view === 'year' ? 1 : 7;
  const count = Math.ceil(slots / size);
  const data = Array.from({ length: count }, (_, i) => ({ first: i * size + 1, last: Math.min((i + 1) * size, slots), income: 0, expense: 0 }));
  for (const point of series) {
    const group = data[Math.floor((point.slot - 1) / size)]!;
    group.income += point.income;
    group.expense += point.expense;
  }
  const columns: Column[] = data.map((point) => ({
    label: view === 'year' ? format.slot(view, period, point.first) : format.days(period, point.first, point.last),
    tick: view === 'year' ? format.slotTick(view, period, point.first) : point.first === point.last ? String(point.first) : `${point.first}–${point.last}`,
    values: [
      { name: t('common.income'), amount: point.income, tone: 'income' },
      { name: t('common.expenses'), amount: point.expense, tone: 'expense' },
    ],
  }));
  const top = Math.max(0, ...data.map((p) => p.income));
  const bottom = Math.max(0, ...data.map((p) => p.expense));
  const step = niceStep(top + bottom, 5);
  const up = Math.max(1, Math.ceil(top / step)) * step;
  const down = Math.max(1, Math.ceil(bottom / step)) * step;
  const y = (value: number) => 8 + ((up - value) / (up + down)) * (HEIGHT - 16);
  const band = (width: number) => (width - LEFT) / count;
  const x = (i: number, width: number) => LEFT + band(width) * (i + 0.5);
  const lines: number[] = [];
  for (let value = -down; value <= up + step / 2; value += step) lines.push(value);

  return (
    <ChartFrame label={t('overview.pulse')} columns={columns} x={x} format={format} tableMode={tableMode}>
      {(width, active) => {
        const bar = Math.max(3, Math.min(48, band(width) * 0.6));
        const radius = Math.min(6, bar / 2);
        const shape = (cx: number, value: number, direction: 1 | -1) => {
          const base = y(0) - direction;
          const height = Math.max(3, Math.abs(y(value * direction) - y(0)) - 1);
          const end = base - direction * height;
          const r = Math.min(radius, height);
          return `M${cx - bar / 2} ${base}V${end + direction * r}Q${cx - bar / 2} ${end} ${cx - bar / 2 + r} ${end}H${cx + bar / 2 - r}Q${cx + bar / 2} ${end} ${cx + bar / 2} ${end + direction * r}V${base}Z`;
        };
        return (
          <>
            {lines.map((value) => (
              <g key={value}>
                <line x1={LEFT} x2={width} y1={y(value)} y2={y(value)} className={Math.abs(value) < step / 2 ? 'chart__base' : 'chart__grid'} />
                <text x={LEFT - 10} y={y(value) + 4} textAnchor="end" className="chart__tick">{format.compact(Math.abs(value))}</text>
              </g>
            ))}
            {active !== null && <rect x={x(active, width) - band(width) / 2} width={band(width)} y={0} height={HEIGHT} className="chart__hover" />}
            {data.map((point, i) => (
              <g key={point.first} className="chart__bars" style={{ '--i': i } as object}>
                {point.income > 0 && <path d={shape(x(i, width), point.income, 1)} className="fill-income" />}
                {point.expense > 0 && <path d={shape(x(i, width), point.expense, -1)} className="fill-expense" />}
              </g>
            ))}
          </>
        );
      }}
    </ChartFrame>
  );
}

/** Spending added up over the period, against the whole previous period. */
export function PaceChart({
  view, period, slots, series, previous, previousSlots, previousName, currentName, lastSlot, format, tableMode,
}: ChartProps & {
  series: SeriesPoint[];
  previous: SeriesPoint[];
  previousSlots: number;
  previousName: string;
  currentName: string;
  /** The line stops here: today, while the period is still running */
  lastSlot: number;
}) {
  const { t } = useI18n();
  const accumulate = (points: SeriesPoint[], count: number) => {
    const map = bySlot(points);
    let sum = 0;
    return Array.from({ length: count }, (_, i) => (sum += map.get(i + 1)?.expense ?? 0));
  };
  const now = accumulate(series, lastSlot);
  const before = accumulate(previous, previousSlots);
  const count = Math.max(slots, previousSlots);
  const columns: Column[] = Array.from({ length: count }, (_, i) => {
    const values: Column['values'] = [];
    if (i < now.length) values.push({ name: currentName, amount: now[i]!, tone: 'ink' });
    if (i < before.length) values.push({ name: previousName, amount: before[i]!, tone: 'faint' });
    return {
      label: i < slots && view === 'year' ? format.slot(view, period, i + 1) : `${t('overview.day')} ${i + 1}`,
      tick: view === 'year' ? format.slotTick(view, period, i + 1) : String(i + 1),
      values,
    };
  });
  const max = Math.max(now.at(-1) ?? 0, before.at(-1) ?? 0);
  const step = niceStep(max, 4);
  const ceiling = Math.max(1, Math.ceil(max / step)) * step;
  const y = (value: number) => 8 + (1 - value / ceiling) * (HEIGHT - 12);
  const x = (i: number, width: number) => LEFT + 8 + ((width - LEFT - 20) * i) / (count - 1);
  const path = (values: number[], width: number) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i, width).toFixed(1)} ${y(v).toFixed(1)}`).join('');

  return (
    <ChartFrame label={t('overview.pace')} columns={columns} x={x} format={format} tableMode={tableMode}>
      {(width, active) => (
        <>
          {Array.from({ length: Math.round(ceiling / step) + 1 }, (_, i) => i * step).map((value) => (
            <g key={value}>
              <line x1={LEFT} x2={width} y1={y(value)} y2={y(value)} className={value ? 'chart__grid' : 'chart__base'} />
              <text x={LEFT - 10} y={y(value) + 4} textAnchor="end" className="chart__tick">{format.compact(value)}</text>
            </g>
          ))}
          {active !== null && <line x1={x(active, width)} x2={x(active, width)} y1={0} y2={HEIGHT - 4} className="chart__cross" />}
          <path d={path(before, width)} className="line line--faint" />
          {lastSlot > 0 && <path d={path(now, width)} className="line line--ink" />}
          {lastSlot > 0 && <circle cx={x(lastSlot - 1, width)} cy={y(now.at(-1)!)} r="5" className="dot" />}
          {active !== null && active < now.length - 1 && <circle cx={x(active, width)} cy={y(now[active]!)} r="4" className="dot" />}
        </>
      )}
    </ChartFrame>
  );
}
