import { CalendarIcon, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject, type ToggleEvent } from 'react';
import { flushSync } from 'react-dom';
import { addDays, daysInMonth, isDate, periodRange, rangeKey, shiftPeriod } from '../../shared/dates';
import type { PeriodView } from '../../shared/types';
import { useI18n } from '../i18n';
import { today, useFormat } from '../lib/format';
import { Button, Field } from './ui';

export const supported = 'popover' in HTMLElement.prototype;
const SIZE = { width: 328, height: 440 };
const RANGE = { width: 328, height: 456 };
const MENU = { width: 220, height: 306 };
const LENGTHS = [7, 14, 30, 60, 90];

/** Puts the keyboard on the picked day, month or length. */
function focusIn(element: HTMLElement) {
  const target = element.querySelector<HTMLElement>('.calendar__body [tabindex="0"], .lengths [aria-pressed="true"], .lengths:not(:has([aria-pressed="true"])) button');
  target?.focus({ preventScroll: true });
  // An old year can be far down its list.
  if (target?.closest('.lengths')) target.scrollIntoView({ block: 'nearest' });
}

/** The small window with a calendar or a list, next to the field or button it belongs to. */
export function Popup({ id, popover, size = SIZE, title, onClose, children }: {
  id: string; size?: typeof SIZE; title?: string; popover: RefObject<HTMLDivElement | null>; onClose?: () => void; children: ReactNode;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  // The popover lives in the top layer, so nothing can cut it off; it is placed next to the field by hand.
  function place(element: HTMLElement) {
    const field = element.closest('.field__box, .picker')!.getBoundingClientRect();
    // Without the scrollbar
    const room = document.documentElement.clientWidth;
    const width = Math.min(size.width, room - 24);
    // Under a button on the right side the window keeps to its right edge.
    const right = element.closest('.picker') !== null && field.left + field.width / 2 > room / 2;
    const above = field.top - 20;
    const below = window.innerHeight - field.bottom - 20;
    const up = below < size.height && above > below;
    element.style.width = `${width}px`;
    element.style.left = `${Math.max(12, Math.min(right ? field.right - width : field.left, room - width - 12))}px`;
    element.style.top = up ? 'auto' : `${Math.max(12, Math.min(field.bottom + 8, window.innerHeight - size.height - 12))}px`;
    element.style.bottom = up ? `${Math.max(12, Math.min(window.innerHeight - field.top + 8, window.innerHeight - size.height - 12))}px` : 'auto';
    element.dataset.up = String(up);
    element.dataset.right = String(right);
  }

  // What is inside stays until the window has faded out.
  const closing = useRef(0);
  function closed() {
    window.clearTimeout(closing.current);
    closing.current = 0;
    setOpen(false);
    onClose?.();
  }
  useEffect(() => () => window.clearTimeout(closing.current), []);

  function beforeToggle(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== 'open') return;
    // Opened again before it was gone: it starts anew.
    if (closing.current) flushSync(closed);
    place(event.currentTarget);
    // Drawn before it shows, so it never flashes empty.
    flushSync(() => setOpen(true));
  }

  // The menu of lengths turns into a calendar, which needs more room.
  const placed = useRef(size);
  useLayoutEffect(() => {
    if (placed.current === size) return;
    placed.current = size;
    const element = popover.current;
    if (!open || !element) return;
    place(element);
    focusIn(element);
  });

  useEffect(() => {
    if (!open) return;
    const close = () => popover.current?.hidePopover();
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [open, popover]);

  return (
    <div ref={popover} id={id} popover="auto" className="calendar" data-small={size !== SIZE && size !== RANGE} role="dialog" aria-label={title ?? t('calendar.title')}
      onBeforeToggle={beforeToggle} onToggle={(event) => {
        // Drawn at once: opened again a moment later, it would otherwise keep the day the keyboard was on before.
        if (event.newState === 'closed') closing.current = window.setTimeout(() => flushSync(closed), 180);
        // Only now is it on screen and able to take the keyboard.
        else focusIn(event.currentTarget);
      }}>
      {open && children}
    </div>
  );
}

/** The name of the shown period. Pressing it opens a list of months or years, or a menu of lengths where "Custom" opens a calendar of days. */
export function PeriodPicker({ mode, value, since, max, onChange }: {
  mode: PeriodView; value: string; /** The first record: nothing to show before it */ since: string; max: string; onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const format = useFormat();
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  const [custom, setCustom] = useState(false);
  const menu = mode !== 'range' || !custom;
  const title = t({ month: 'calendar.pickMonth', year: 'calendar.pickYear', range: 'calendar.pickDates' }[mode] as 'calendar.pickMonth');
  const heading = mode === 'range' ? t('calendar.lengths') : t(mode === 'year' ? 'overview.year' : 'overview.month');
  const start = mode === 'range' || since.slice(0, value.length) < value ? since.slice(0, 7) : value;
  const lastYear = Number(max.slice(0, 4));
  const years = Array.from({ length: lastYear - Number(start.slice(0, 4)) + 1 }, (_, i) => String(lastYear - i));
  /** The year whose months are listed, when it is not the picked one */
  const [year, setYear] = useState<string | null>(null);
  const shownYear = year ?? value.slice(0, 4);
  // As tall as its longest year, so a short list stays right under the button.
  const rows = Math.min(12, (lastYear - Number(start.slice(0, 4))) * 12 + Number(max.slice(5, 7)) - Number(start.slice(5, 7) || 1) + 1);
  const months = useMemo(() => ({ width: 200, height: rows * 40 + 56 }), [rows]);
  // Days that end today go by their number, any others by their dates.
  const { to, slots } = periodRange(mode, value);
  const length = mode === 'range' && to === max && LENGTHS.includes(slots) ? slots : null;
  const days = (count: number) => t('calendar.days', { count: String(count) });
  const pick = (next: string) => {
    onChange(next);
    popover.current?.hidePopover();
  };
  const name = (
    <span aria-live="polite">
      {length ? days(length) : mode === 'month'
        ? <><span className="picker__long">{format.period(mode, value)}</span><span className="picker__brief">{format.monthBrief(value)}</span></>
        : format.period(mode, value)}
    </span>
  );
  if (!supported) return name;
  return (
    <div className="picker">
      <button type="button" className="picker__open" popoverTarget={id}>
        <span className="sr-only">{title}: </span>
        <span key={value} className="picker__name">{name}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <Popup id={id} popover={popover} size={mode === 'month' ? months : menu ? MENU : RANGE} title={menu ? heading : undefined} onClose={() => { setCustom(false); setYear(null); }}>
        {mode === 'month' ? (
          <div className="lengths">
            <div className="lengths__year">
              <p aria-live="polite">{shownYear}</p>
              {years.length > 1 && ([['calendar.previousYear', 1, ChevronLeft], ['calendar.nextYear', -1, ChevronRight]] as const).map(([label, by, Icon]) => {
                const next = years[years.indexOf(shownYear) + by];
                return <button key={label} type="button" aria-label={t(label)} disabled={!next} onClick={() => setYear(next!)}><Icon size={20} aria-hidden="true" /></button>;
              })}
            </div>
            {Array.from({ length: 12 }, (_, i) => 12 - i).map((slot) => ({ slot, key: `${shownYear}-${String(slot).padStart(2, '0')}` })).filter(({ key }) => key >= start && key <= max.slice(0, 7)).map(({ slot, key }) => (
              <button key={key} type="button" aria-label={format.period('month', key)} aria-pressed={key === value} onClick={() => pick(key)}>
                {format.slot('year', shownYear, slot)}
                {key === value && <Check size={20} aria-hidden="true" />}
              </button>
            ))}
          </div>
        ) : mode === 'year' ? (
          <div className="lengths">
            <p>{heading}</p>
            {years.map((year) => (
              <button key={year} type="button" aria-pressed={year === value} onClick={() => pick(year)}>
                {year}
                {year === value && <Check size={20} aria-hidden="true" />}
              </button>
            ))}
          </div>
        ) : menu ? (
          <div className="lengths">
            <p>{heading}</p>
            {LENGTHS.map((count) => (
              <button key={count} type="button" aria-pressed={count === length} onClick={() => pick(rangeKey(addDays(max, 1 - count), max))}>
                {days(count)}
                {count === length && <Check size={20} aria-hidden="true" />}
              </button>
            ))}
            <button type="button" className="lengths__custom" onClick={() => setCustom(true)}>
              {t('calendar.custom')}
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        ) : <Calendar mode={mode} value={value} min="1970-01-01" max={max} onPick={pick} />}
      </Popup>
    </div>
  );
}

/** A date that can be typed, or picked from our own calendar. Weeks start on Monday. */
export function DateField({ label, value, min, max, error, optional, onChange }: {
  label: string; value: string; min: string; max: string; error?: string | null; /** May be left empty: the calendar then offers that instead of today and yesterday */ optional?: boolean; onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);

  return (
    <div className={supported ? 'date-field' : undefined}>
      <Field label={label} type="date" name="date" value={value} min={min} max={max} required={!optional} error={error}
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
              <CalendarIcon size={20} viewBox="0 -.8 24 24" aria-hidden="true" />
            </button>
            <Popup id={id} popover={popover}>
              <Calendar mode="day" value={value} min={min} max={max} optional={optional} onPick={(date) => {
                onChange(date);
                popover.current?.hidePopover();
              }} />
            </Popup>
          </>
        )}
      />
    </div>
  );
}

/** Picks a day, or a first and a last day; `value` and the answer are a date or a range key. */
function Calendar({ mode, value, min, max, optional, onPick }: {
  mode: 'day' | 'range'; value: string; min: string; max: string; optional?: boolean; onPick: (value: string) => void;
}) {
  const { t } = useI18n();
  const format = useFormat();
  const now = today();
  const clamp = (date: string) => (date < min ? min : date > max ? max : date);
  const [cursor, setCursor] = useState(() => {
    const date = value.slice(-10);
    return clamp(isDate(date) ? date : now);
  });
  const [months, setMonths] = useState(false);
  /** A new range before it is confirmed: only its first day, or both */
  const [draft, setDraft] = useState<{ from: string; to?: string } | null>(null);
  const picking = draft !== null && !draft.to;
  const range = draft?.to ? rangeKey(draft.from, draft.to) : null;
  const [first, last] = mode !== 'range' ? [value, value] : draft ? [draft.from, draft.to ?? draft.from] : (value.split('_') as [string, string]);
  const pickDay = (date: string) => {
    if (mode === 'day') return onPick(date);
    if (picking) setDraft(date < draft.from ? { from: date, to: draft.from } : { from: draft.from, to: date });
    else setDraft({ from: date });
    setTurn(0);
    setCursor(date);
  };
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

  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, i) => format.weekday(i)), [format]);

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
  const quick = optional ? [{ key: '', label: t('calendar.none') }] : [{ key: now, label: t('common.today') }, { key: addDays(now, -1), label: t('common.yesterday') }];
  return (
    <>
      <div className="calendar__head">
        <button type="button" className="round-btn" aria-label={t(months ? 'calendar.previousYear' : 'calendar.previousMonth')} disabled={!reachable(step(-1))} onClick={() => go(-1)}>
          <ChevronLeft size={20} />
        </button>
        <button type="button" className="calendar__title" aria-expanded={months} onClick={() => { setTurn(0); setMonths(!months); }}>
          <span aria-live="polite">{months ? year : format.period('month', month)}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        <button type="button" className="round-btn" aria-label={t(months ? 'calendar.nextYear' : 'calendar.nextMonth')} disabled={!reachable(step(1))} onClick={() => go(1)}>
          <ChevronRight size={20} />
        </button>
      </div>
      {mode === 'range' && <p className="calendar__hint" aria-live="polite">{range ? format.period('range', range) : t(picking ? 'calendar.lastDay' : 'calendar.firstDay')}</p>}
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
                  aria-pressed={date === first || date === last} data-end={mode !== 'range' || first === last ? undefined : date === first ? 'first' : date === last ? 'last' : undefined}
                  data-between={(date > first! && date < last!) || undefined}
                  aria-current={date === now ? 'date' : undefined} onClick={() => pickDay(date)}>
                  {i + 1}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {mode === 'day' && <div className="calendar__foot">
        {quick.map(({ key, label }) => (
          <button key={key} type="button" className="calendar__quick" disabled={key > max} aria-pressed={key === value} onClick={() => onPick(key)}>{label}</button>
        ))}
      </div>}
      {mode === 'range' && <Button className="calendar__confirm" disabled={!range} onClick={() => range && onPick(range)}>{t('calendar.confirm')}</Button>}
    </>
  );
}
