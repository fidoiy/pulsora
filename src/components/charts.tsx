import { Check } from 'lucide-react';
import { useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { scaleOf, smooth } from '../lib/curve';
import type { Format } from '../lib/format';
import { Amount } from './ui';

export interface Column {
  label: string;
  tick: string;
  amount: number;
  /** The month a press on the column opens */
  opens?: string;
}

/** Spending in columns. One of them is lit; a finger, a mouse or the arrow keys light another and tell its sum, a press or Enter opens it. */
export function Columns({ label, name, columns, lit, format, onOpen }: { label: string; name: string; columns: Column[]; lit: number; format: Format; onOpen: (month: string) => void }) {
  const [active, setActive] = useState<number | null>(null);
  // A pressed column stays lit until its month has come and lights it itself.
  const [was, setWas] = useState(lit);
  if (was !== lit) { setWas(lit); setActive(null); }
  const most = Math.max(1, ...columns.map((column) => column.amount));
  const on = active ?? lit;
  const last = columns.length - 1;

  const under = (event: MouseEvent) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return Math.min(last, Math.max(0, Math.floor(((event.clientX - left) / width) * columns.length)));
  };
  const point = (event: PointerEvent) => setActive(under(event));
  const open = (index: number | null) => {
    const month = index === null ? undefined : columns[index]?.opens;
    if (month) onOpen(month);
  };
  const move = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (event.key === 'Escape') setActive(null);
    if (event.key === 'Enter') open(active);
    if (!step) return;
    event.preventDefault();
    setActive((index) => Math.min(last, Math.max(0, index === null ? (step > 0 ? 0 : last) : index + step)));
  };

  const shown = active === null ? undefined : columns[active];
  const middle = ((on + 0.5) / columns.length) * 100;
  return (
    <div className="chart" role="group" aria-label={label} tabIndex={0} data-many={columns.length > 7 || undefined} data-long={columns.some((column) => column.tick.length > 4) || undefined}
      onPointerMove={point} onPointerDown={point} onPointerLeave={(event) => event.pointerType === 'mouse' && setActive(null)}
      onClick={(event) => open(under(event))} onKeyDown={move} onBlur={() => setActive(null)}>
      <div className="chart__columns" aria-hidden="true">
        {columns.map((column, i) => (
          // Where there is little room only every second name stays, always with the lit one.
          <span key={column.label} data-on={i === on || undefined} data-second={(i - on) % 2 !== 0 || undefined} data-opens={column.opens ? true : undefined}>
            <span><i style={{ height: `${(column.amount / most) * 100}%` }}>{i === on && column.amount > 0 && <b><Check size={12} /></b>}</i></span>
            <small>{column.tick}</small>
          </span>
        ))}
      </div>
      <div aria-live="polite">
        {shown && (
          // Beside its column, on the side with more room
          <div className="tooltip" style={middle < 50 ? { left: `calc(${middle}% + 22px)` } : { right: `calc(${100 - middle}% + 22px)` }}>
            <p>{shown.label}</p>
            <p><span>{name}</span> <strong><Amount text={format.money(shown.amount)} /></strong></p>
          </div>
        )}
      </div>
    </div>
  );
}

export interface Point {
  label: string;
  /** Written under the line where there is room */
  tick: string;
  amount: number;
}

/** A sum over time as one soft line, with even sums beside it. A finger, a mouse or the arrow keys pick a day, and whoever draws the line tells its sum above, so nothing covers the line. `points` begin with the one before the period, which only the line needs. */
export function Line({ label, points, format, active, onPick }: { label: string; points: Point[]; format: Format; active: number | null; onPick: (index: number | null) => void }) {
  const last = points.length - 1;
  const scale = scaleOf(points.map(({ amount }) => amount));
  const [low, high] = [scale[0]!, scale.at(-1)!];
  const x = (index: number) => (index / last) * 100;
  const y = (amount: number) => 100 - ((amount - low) / (high - low)) * 100;
  const path = smooth(points.map(({ amount }, i) => [x(i), y(amount)]));
  // Up to five days under the line, at even distances: the first, the last and those between them.
  const steps = Math.min(4, last - 1);
  const ticks = Array.from({ length: steps + 1 }, (_, i) => (steps ? Math.round(1 + ((last - 1) * i) / steps) : last));

  const point = (event: PointerEvent) => {
    const { left, width } = event.currentTarget.querySelector('.line__field')!.getBoundingClientRect();
    onPick(Math.min(last, Math.max(1, Math.round(((event.clientX - left) / width) * last))));
  };
  const move = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (event.key === 'Escape') onPick(null);
    if (!step) return;
    event.preventDefault();
    onPick(Math.min(last, Math.max(1, active === null ? (step > 0 ? 1 : last) : active + step)));
  };
  const on = active ?? last;
  return (
    <div className="chart line" role="group" aria-label={label} tabIndex={0} onPointerMove={point} onPointerDown={point}
      onPointerLeave={(event) => event.pointerType === 'mouse' && onPick(null)} onKeyDown={move} onBlur={() => onPick(null)}>
      <div className="line__field">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {scale.map((amount) => <path key={amount} className="line__rule" data-zero={amount === 0 || undefined} d={`M0 ${y(amount)}H100`} />)}
          <path className="line__under" d={`${path}V${y(Math.min(high, Math.max(low, 0)))}H0Z`} />
          <path d={path} opacity={active === null ? undefined : 0.35} />
        </svg>
        {/* What came after the picked day goes pale. */}
        {active !== null && <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ clipPath: `inset(-8px ${100 - x(on)}% -8px -8px)` }} aria-hidden="true"><path d={path} /></svg>}
        {active !== null && <span className="line__day" style={{ left: `${x(on)}%` }} aria-hidden="true" />}
        <i style={{ left: `${x(on)}%`, top: `${y(points[on]!.amount)}%` }} aria-hidden="true" />
      </div>
      <div className="line__scale" aria-hidden="true">
        {scale.map((amount) => <span key={amount} style={{ top: `${y(amount)}%` }}>{amount < 0 && '−'}{format.brief(Math.abs(amount))}</span>)}
      </div>
      <div className="line__ticks" data-many={steps === 4 || undefined} aria-hidden="true">
        {ticks.map((index, i) => <span key={index} data-end={i === steps ? 'last' : i ? undefined : 'first'} style={{ left: `${x(index)}%` }}>{points[index]!.tick}</span>)}
      </div>
    </div>
  );
}
