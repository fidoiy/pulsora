import { Check } from 'lucide-react';
import { useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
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
            <span><i style={{ height: `${(column.amount / most) * 100}%` }}>{i === on && column.amount > 0 && <b><Check size={12} strokeWidth={3} /></b>}</i></span>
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
