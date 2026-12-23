import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ToggleEvent } from 'react';
import { flushSync } from 'react-dom';
import { addDays, daysInMonth, isDate, shiftPeriod } from '../../shared/dates';
import { useI18n } from '../i18n';
import { today, useFormat } from '../lib/format';
import { Field } from './ui';

const supported = 'popover' in HTMLElement.prototype;
const WIDTH = 328;
const HEIGHT = 440;

/** A date that can be typed, or picked from our own calendar. Weeks start on Monday. */
export function DateField({ label, value, min, max, error, onChange }: {
  label: string; value: string; min: string; max: string; error?: string | null; onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // The popover lives in the top layer, so nothing can cut it off; it is placed next to the field by hand.
  function place(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== 'open') return;
    const element = event.currentTarget;
    const field = element.closest('.field__box')!.getBoundingClientRect();
    const width = Math.min(WIDTH, window.innerWidth - 24);
    const above = field.top - 20;
    const below = window.innerHeight - field.bottom - 20;
    const up = below < HEIGHT && above > below;
    element.style.width = `${width}px`;
    element.style.left = `${Math.max(12, Math.min(field.left, window.innerWidth - width - 12))}px`;
    element.style.top = up ? 'auto' : `${Math.max(12, Math.min(field.bottom + 8, window.innerHeight - HEIGHT - 12))}px`;
    element.style.bottom = up ? `${Math.max(12, Math.min(window.innerHeight - field.top + 8, window.innerHeight - HEIGHT - 12))}px` : 'auto';
    element.dataset.up = String(up);
    // Drawn before it shows, so it never flashes empty.
    flushSync(() => setOpen(true));
  }

  useEffect(() => {
    if (!open) return;
    const close = () => popover.current?.hidePopover();
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [open]);

  return (
    <div className={supported ? 'date-field' : undefined}>
      <Field label={label} type="date" name="date" value={value} min={min} max={max} required error={error}
        onChange={(event) => onChange(event.target.value)}
        onClick={(event) => supported && event.preventDefault()}
        onKeyDown={(event) => {
          // These keys would open the browser's own calendar.
          if (!supported || !(event.key === ' ' || event.key === 'F4' || (event.altKey && event.key === 'ArrowDown'))) return;
          event.preventDefault();
          popover.current?.showPopover();
        }}
        trailing={supported && (
          <>
            <button type="button" className="field__action date-field__open" popoverTarget={id} aria-label={t('calendar.open')}>
              <CalendarDays size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <div ref={popover} id={id} popover="auto" className="calendar" role="dialog" aria-label={t('calendar.title')}
              onBeforeToggle={place} onToggle={(event) => {
                if (event.newState === 'closed') setOpen(false);
                // Only now is it on screen and able to take the keyboard.
                else event.currentTarget.querySelector<HTMLElement>('.calendar__body [tabindex="0"]')?.focus({ preventScroll: true });
              }}>
              {open && (
                <Calendar value={value} min={min} max={max} onPick={(date) => {
                  onChange(date);
                  popover.current?.hidePopover();
                }} />
              )}
            </div>
          </>
        )}
      />
    </div>
  );
}

function Calendar({ value, min, max, onPick }: { value: string; min: string; max: string; onPick: (date: string) => void }) {
  const { t, locale } = useI18n();
  const format = useFormat();
  const now = today();
  const clamp = (date: string) => (date < min ? min : date > max ? max : date);
  const [cursor, setCursor] = useState(() => clamp(isDate(value) ? value : now));
  const [months, setMonths] = useState(false);
  /** Which way the page turned, for the slide. Keys move without it. */
  const [turn, setTurn] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const takeFocus = useRef(false);
  const month = cursor.slice(0, 7);
  const year = cursor.slice(0, 4);

  useEffect(() => {
    if (!takeFocus.current) return;
    takeFocus.current = false;
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  }, [cursor, months]);

  const weekdays = useMemo(() => {
    const name = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    return Array.from({ length: 7 }, (_, i) => name.format(Date.UTC(2024, 0, 1 + i)));
  }, [locale]);

  /** The same day in another month, or the last one that exists there. */
  const inMonth = (key: string) => {
    const [y, m] = key.split('-').map(Number) as [number, number];
    return clamp(`${key}-${String(Math.min(Number(cursor.slice(8)), daysInMonth(y, m))).padStart(2, '0')}`);
  };
  const step = (by: number) => shiftPeriod('month', month, months ? by * 12 : by);
  const reachable = (key: string) => (months ? key.slice(0, 4) >= min.slice(0, 4) && key.slice(0, 4) <= max.slice(0, 4) : key >= min.slice(0, 7) && key <= max.slice(0, 7));
  const go = (by: number) => {
    setTurn(by);
    setCursor(inMonth(step(by)));
  };

  function keys(event: KeyboardEvent) {
    const across = months ? 3 : 7;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -across, ArrowDown: across }[event.key];
    const page = { PageUp: -1, PageDown: 1 }[event.key];
    if (!by && !page) return;
    event.preventDefault();
    takeFocus.current = true;
    setTurn(0);
    if (page) setCursor(inMonth(step(page)));
    else setCursor(months ? inMonth(shiftPeriod('month', month, by!)) : clamp(addDays(cursor, by!)));
  }

  const [y, m] = month.split('-').map(Number) as [number, number];
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const quick = [{ date: now, label: t('common.today') }, { date: addDays(now, -1), label: t('common.yesterday') }];
  return (
    <>
      <div className="calendar__head">
        <button type="button" className="calendar__title" aria-expanded={months} onClick={() => { setTurn(0); setMonths(!months); }}>
          <span aria-live="polite">{months ? year : format.period('month', month)}</span>
          <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
        </button>
        <button type="button" className="round-btn" aria-label={t(months ? 'calendar.previousYear' : 'calendar.previousMonth')} disabled={!reachable(step(-1))} onClick={() => go(-1)}>
          <ChevronLeft size={18} strokeWidth={1.75} />
        </button>
        <button type="button" className="round-btn" aria-label={t(months ? 'calendar.nextYear' : 'calendar.nextMonth')} disabled={!reachable(step(1))} onClick={() => go(1)}>
          <ChevronRight size={18} strokeWidth={1.75} />
        </button>
      </div>
      <div ref={grid} className="calendar__body" onKeyDown={keys}>
        {months ? (
          <div key={year} className="calendar__months" data-turn={turn}>
            {Array.from({ length: 12 }, (_, i) => {
              const key = `${year}-${String(i + 1).padStart(2, '0')}`;
              return (
                <button key={key} type="button" className="calendar__month" tabIndex={key === month ? 0 : -1} disabled={key < min.slice(0, 7) || key > max.slice(0, 7)}
                  aria-label={format.period('month', key)} aria-pressed={key === month} onClick={() => {
                    takeFocus.current = true;
                    setTurn(0);
                    setCursor(inMonth(key));
                    setMonths(false);
                  }}>
                  {format.slotTick('year', year, i + 1)}
                </button>
              );
            })}
          </div>
        ) : (
          <div key={month} className="calendar__days" data-turn={turn}>
            {weekdays.map((name) => <span key={name} className="calendar__weekday" aria-hidden="true">{name}</span>)}
            {Array.from({ length: daysInMonth(y, m) }, (_, i) => {
              const date = `${month}-${String(i + 1).padStart(2, '0')}`;
              return (
                <button key={date} type="button" className="calendar__day" style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
                  tabIndex={date === cursor ? 0 : -1} disabled={date < min || date > max} aria-label={format.fullDate(date)}
                  aria-pressed={date === value} aria-current={date === now ? 'date' : undefined} onClick={() => onPick(date)}>
                  {i + 1}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="calendar__foot">
        {quick.map(({ date, label }) => (
          <button key={date} type="button" className="calendar__quick" disabled={date > max} aria-pressed={date === value} onClick={() => onPick(date)}>{label}</button>
        ))}
      </div>
    </>
  );
}
