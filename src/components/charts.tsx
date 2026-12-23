import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { PeriodView, SeriesPoint } from '../../shared/types';
import { useI18n } from '../i18n';
import type { Format } from '../lib/format';
import { Amount, Trend } from './ui';

const HEIGHT = 150;
const LEFT = 48;
const AXIS = 28;

interface Column {
  label: string;
  tick: string;
  values: { name: string; amount: number; tone: 'ink' | 'faint' }[];
}

/** A round step so that at most `count` steps cover the maximum: 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(max: number, count: number): number {
  if (max <= 0) return 1;
  const raw = max / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
}

/** The frame of a chart: size, axis labels, the hovered column with its tooltip, and the keyboard. */
function ChartFrame({
  label, columns, x, format, height, tickWidth, children,
}: {
  label: string;
  columns: Column[];
  x: (index: number, width: number) => number;
  format: Format;
  height: number;
  /** Room one label under the axis needs */
  tickWidth: number;
  children: (width: number, active: number | null) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry!.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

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

  const shown = active === null ? undefined : columns[active];
  // Spending of the two periods up to this point
  const [amount, before] = shown?.values.map((value) => value.amount) ?? [];
  const share = before && amount !== undefined ? (amount - before) / before : 0;
  const change = Math.abs(share) < 0.005 ? null : share;
  const every = Math.ceil(columns.length / Math.max(1, Math.floor((width - LEFT) / tickWidth)));
  return (
    <div
      ref={box}
      className="chart"
      style={{ minHeight: height + AXIS }}
      role="group"
      aria-label={label}
      tabIndex={0}
      onPointerMove={point}
      onPointerDown={point}
      onPointerLeave={(event) => event.pointerType === 'mouse' && setActive(null)}
      onKeyDown={move}
      onBlur={() => setActive(null)}
    >
      {width > 0 && (
        <svg width={width} height={height + AXIS} aria-hidden="true">
          {children(width, active)}
          {columns.map((column, i) =>
            i % every === 0 && (
              <text key={i} x={x(i, width)} y={height + AXIS - 6} textAnchor="middle" className="chart__tick">{column.tick}</text>
            ),
          )}
        </svg>
      )}
      <div aria-live="polite">
        {shown && (
          <div className="tooltip" style={{ transform: `translateX(calc(${Math.min(Math.max(x(active!, width), 92), width - 92)}px - 50%))` }}>
            <p className="tooltip__head">
              {shown.label}
              {change !== null && <Trend up={change > 0} good={change < 0}>{format.percent(Math.abs(change))}</Trend>}
            </p>
            {shown.values.map((value) => (
              <p key={value.name} className="tooltip__row" data-tone={value.tone}>
                <strong><Amount text={format.money(value.amount)} /></strong> <span>{value.name}</span>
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
}

const bySlot = (points: SeriesPoint[]) => new Map(points.map((p) => [p.slot, p]));

/** Spending added up over the period, against the whole previous period. */
export function PaceChart({
  view, period, slots, series, previous, previousSlots, previousName, currentName, lastSlot, format,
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
      label: i < slots && view !== 'month' ? format.slot(view, period, i + 1) : `${t('overview.day')} ${i + 1}`,
      tick: view !== 'month' ? format.slotTick(view, period, i + 1) : String(i + 1),
      values,
    };
  });
  const max = Math.max(now.at(-1) ?? 0, before.at(-1) ?? 0);
  const step = niceStep(max, 2);
  const ceiling = Math.max(1, Math.ceil(max / step)) * step;
  const y = (value: number) => 8 + (1 - value / ceiling) * (HEIGHT - 12);
  const x = (i: number, width: number) => LEFT + 8 + ((width - LEFT - 20) * i) / Math.max(1, count - 1);
  const path = (values: number[], width: number) => values.map((v, i) => `${i ? 'L' : 'M'}${x(i, width).toFixed(1)} ${y(v).toFixed(1)}`).join('');

  return (
    <ChartFrame label={t('overview.pace')} columns={columns} x={x} format={format} height={HEIGHT} tickWidth={view === 'range' ? 64 : 36}>
      {(width, active) => (
        <>
          {Array.from({ length: Math.round(ceiling / step) + 1 }, (_, i) => i * step).map((value) => (
            <g key={value}>
              <line x1={LEFT} x2={width} y1={y(value)} y2={y(value)} className={value ? 'chart__grid' : 'chart__base'} />
              <text x={LEFT - 10} y={y(value) + 4} textAnchor="end" className="chart__tick">{format.compact(value)}</text>
            </g>
          ))}
          {active !== null && <line x1={x(active, width)} x2={x(active, width)} y1={0} y2={HEIGHT - 4} className="chart__cross" />}
          <path key={`before-${period}`} d={path(before, width)} className="line line--faint" />
          {lastSlot > 0 && <path key={`now-${period}`} d={path(now, width)} className="line line--ink" />}
          {lastSlot > 0 && <circle key={`end-${period}`} cx={x(lastSlot - 1, width)} cy={y(now.at(-1)!)} r="5" className="dot dot--end" />}
          {active !== null && active < now.length - 1 && <circle cx={x(active, width)} cy={y(now[active]!)} r="4" className="dot" />}
        </>
      )}
    </ChartFrame>
  );
}
