import { ArrowDownRight, ArrowUpRight, Calculator as CalculatorIcon, Check, CloudAlert, Eye, EyeOff, Trash2, TriangleAlert, X } from 'lucide-react';
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { commaToPoint, currencyDecimals, currencyWord, groupAmountInput } from '../../shared/money';
import { useI18n } from '../i18n';
import { isSign, isSum, press, resultOf, written } from '../lib/calculator';
import { useData } from '../lib/data';
import { T_LEAVE } from '../lib/motion';
import { Fold } from './Cover';
import { Calculator } from './Calculator';
import { Signal } from './icons';

export function Button({
  variant = 'solid', busy, busyLabel, children, className = '', ...props
}: ComponentProps<'button'> & { variant?: 'solid' | 'line' | 'danger' | 'quiet'; busy?: boolean; busyLabel?: string }) {
  return (
    <button type="button" className={`btn btn--${variant} ${className}`} disabled={busy} aria-busy={busy || undefined} {...props}>
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

/** In a window longer than the screen a message may be past its edge: a press that failed must not look like nothing happened. A field comes together with its message. */
export function comeIntoView(message: Element | null) {
  if (message?.closest('dialog')) (message.closest('.field, .amount') ?? message).scrollIntoView({ block: 'nearest' });
}

/** With an icon inside the field, the label is the text of the empty field and is only read aloud. */
type FieldProps = ComponentProps<'input'> & { label: string; error?: string | null; hint?: string; icon?: ReactNode; trailing?: ReactNode };

export function Field({ label, error, hint, icon, trailing, ...props }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="field" data-filled={icon ? '' : undefined}>
      <label htmlFor={id} className={icon ? 'sr-only' : undefined}>{label}</label>
      <div className="field__box">
        {icon}
        <input id={id} placeholder={icon ? label : undefined} aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} {...props} />
        {trailing}
      </div>
      {note && <p ref={error ? comeIntoView : undefined} id={`${id}-note`} className={error ? 'field__error' : 'field__hint'}>{note}</p>}
    </div>
  );
}

/** A large field for a sum: it groups the digits while they are typed. */
export function AmountInput({ label, currency, value, error, autoFocus, describedBy, calculator, onChange, onLeave }: {
  label: string; currency: string; value: string; error: string | null; autoFocus?: boolean; describedBy?: string; /** With a button that opens the keys of a calculator */ calculator?: boolean; onChange: (value: string) => void; onLeave?: () => void;
}) {
  const { t, locale } = useI18n();
  const decimals = currencyDecimals(currency);
  const field = useRef<HTMLInputElement>(null);
  // What is being counted, or null while the keys are away. The large number is always the result, so the form can be saved at any moment.
  const [counting, setCounting] = useState<string | null>(null);
  const open = counting !== null;
  // The sum was changed from outside, by another card: the counting goes on from it.
  const text = open && resultOf(counting, decimals) === value ? counting : value.replaceAll(',', '');
  const type = (key: string) => {
    const next = press(text, key, decimals);
    setCounting(next);
    onChange(resultOf(next, decimals));
  };
  /** "=" leaves the result to go on with; when there is nothing to count, the keys go away. */
  const finish = () => setCounting(isSum(text) && value ? value.replaceAll(',', '') : null);
  const toggle = () => {
    setCounting(open ? null : text);
    // The keys of a phone would cover ours; a computer keeps its own.
    if (window.matchMedia('(pointer: coarse)').matches) field.current!.blur();
    else field.current!.focus({ preventScroll: true });
  };
  return (
    <div className="amount">
      <label htmlFor="amount" className="sr-only">{label}</label>
      {/* The whole field is for typing, also beside the number */}
      <div className="amount__line" data-calculator={calculator} style={{ '--length': Math.max(value.length, 5) + currencyWord(currency, locale).length * 1.1 } as object}
        onMouseDown={(event) => {
          const input = event.currentTarget.querySelector('input')!;
          if (event.target === input) return;
          event.preventDefault();
          if (!open || !window.matchMedia('(pointer: coarse)').matches) input.focus();
        }}>
        {open && <span className="amount__sum" aria-live="polite">{isSum(text) ? written(text, decimals) : t('calculator.example')}</span>}
        <span className="amount__number" data-value={value || '0'}><input
          ref={field}
          id="amount"
          readOnly={open}
          onKeyDown={(event) => {
            if (!calculator || event.ctrlKey || event.metaKey || event.altKey) return;
            const key = event.key === 'Backspace' ? 'back' : event.key === ',' ? '.' : event.key;
            // A sign opens the calculator by itself; Enter is its last key, and Escape closes it before the window.
            if (open && key === 'Escape') setCounting(null);
            else if (open && (key === 'Enter' || key === '=')) finish();
            else if (isSign(key) ? text : open && (/^[\d.%]$/.test(key) || key === 'back')) type(key);
            else return;
            event.preventDefault();
          }}
          size={1}
          name="amount"
          autoFocus={autoFocus}
          autoComplete="off"
          inputMode={decimals ? 'decimal' : 'numeric'}
          placeholder="0"
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'amount-error' : describedBy}
          onBlur={onLeave}
          onChange={(event) => {
            const { selectionStart } = event.target;
            const typed = decimals ? commaToPoint(event.target.value, selectionStart ?? 0, value) : event.target.value;
            const next = groupAmountInput(typed, decimals);
            // Keep the caret after the same digit while the separators move around it.
            const digits = typed.slice(0, selectionStart ?? typed.length).replace(/[^\d.]/g, '').length;
            onChange(next);
            const input = event.target;
            requestAnimationFrame(() => {
              let position = 0;
              for (let seen = 0; position < next.length && seen < digits; position++) if (next[position] !== ',') seen++;
              input.setSelectionRange(position, position);
            });
          }}
        /></span>
        <span aria-hidden="true">{currencyWord(currency, locale)}</span>
        {calculator && (
          <button type="button" className="amount__calculator" aria-label={t('calculator.title')} aria-expanded={open} onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }} onClick={toggle}>
            <CalculatorIcon size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      {error && <p ref={comeIntoView} id="amount-error" className="field__error">{error}</p>}
      <Fold hidden={!open}><Calculator point={decimals > 0} counting={isSum(text)} onPress={type} onDone={finish} /></Fold>
    </div>
  );
}

export function PasswordField(props: Omit<FieldProps, 'type' | 'trailing'>) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const caret = useRef<[number, number] | null>(null);
  const input = () => button.current!.parentElement!.querySelector('input')!;
  const toggle = () => {
    const field = input();
    caret.current = document.activeElement === field ? [field.selectionStart ?? 0, field.selectionEnd ?? 0] : null;
    setVisible(!visible);
  };
  // Browsers move the caret when a field changes its type: put it back.
  useLayoutEffect(() => {
    if (caret.current) input().setSelectionRange(...caret.current);
  }, [visible]);
  return (
    <Field
      {...props}
      type={visible ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      trailing={
        <button ref={button} type="button" className="field__action" aria-label={t(visible ? 'auth.hide' : 'auth.show')}
          onMouseDown={(event) => event.preventDefault()} onClick={toggle}>
          {visible ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      }
    />
  );
}

/** One choice out of a few, always visible. Real radio buttons, so arrow keys work. */
export function Segmented<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T | null; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (value: T) => void }) {
  const name = useId();
  return (
    <fieldset className="segmented" style={{ '--count': options.length, '--index': options.findIndex((o) => o.value === value) } as object}>
      <legend className="sr-only">{label}</legend>
      {value !== null && <span className="segmented__thumb" aria-hidden="true" />}
      {options.map((option) => (
        <label key={option.value}>
          <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
          <span>{option.icon}{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** An arrow in a small circle, for a change against the period before. Green is good news, red is not. */
export function Trend({ up, good, children }: { up: boolean; good: boolean; children?: ReactNode }) {
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return <span className="trend" data-good={good}><i aria-hidden="true"><Icon size={12} /></i>{children}</span>;
}

/** The digits a wheel passes on its way, one per line, and where it starts and stops. */
function wheel(old: number, next: number, down: boolean, turn: boolean) {
  const steps = ((down ? old - next : next - old) + 10) % 10 + (turn ? 10 : 0);
  const digits = Array.from({ length: steps + 1 }, (_, i) => (down ? next + i : old + i) % 10);
  return { strip: digits.join('\n'), from: down ? 0 - steps : 0, to: down ? 0 : 0 - steps };
}

/** The parts of the balance stop one after another: the number, its fraction, the word. How many places later each one starts. */
const LAST: Record<string, number> = { balance: 0, 'balance-cents': 8, 'balance-word': 10 };

/**
 * A number like the counter of a meter: every digit is a wheel that turns to its place, the last one stops last.
 * The first time it comes up from zero; after that only the digits that changed turn, up or down with the sum.
 * A word, such as the currency, comes up letter by letter in the same way.
 * The page always holds the final number as text, the wheels are only drawn over it.
 */
export function Count({ text, id }: { text: string; id: string }) {
  const { counted } = useData();
  const [state, setState] = useState(() => ({ text, from: counted.get(id) ?? '', moving: counted.get(id) !== text }));
  if (state.text !== text) setState({ text, from: state.text, moving: true });
  useEffect(() => {
    counted.set(id, text);
    if (!state.moving) return;
    const timer = window.setTimeout(() => setState((now) => ({ ...now, moving: false })), 1300);
    return () => window.clearTimeout(timer);
  }, [counted, id, text, state]);
  if (!state.moving) return <bdi className="count">{text}</bdi>;

  const old = state.from.replace(/\D/g, '');
  const next = text.replace(/\D/g, '');
  const down = Number(old) > Number(next);
  const before = old.slice(-next.length).padStart(next.length, '0');
  const isWord = !next;
  let place = -1;
  // Only the balance winds up all the way; other sums appear while someone is about to read them.
  const slow = !old && id in LAST;
  const late = slow ? LAST[id]! : 0;
  return (
    <bdi className="count" data-slow={slow || undefined}>
      {[...text].map((char, i) => {
        if (isWord) return <bdi key={`${i}${text}`} className="wheel" data-strip={`\u00a0\n${char}`} style={{ '--from': 0, '--to': -1, '--place': i + late } as object}>{char}</bdi>;
        if (!/\d/.test(char)) return <bdi key={i}>{char}</bdi>;
        place++;
        const first = slow && place >= next.length - 3;
        if (!first && before[place] === char) return <bdi key={i}>{char}</bdi>;
        const { strip, from, to } = wheel(Number(before[place]), Number(char), down, first);
        return <bdi key={`${i}${text}`} className="wheel" data-strip={strip} style={{ '--from': from, '--to': to, '--place': place + late } as object}>{char}</bdi>;
      })}
    </bdi>
  );
}

/** A heading whose words come up one after another. */
export function Words({ text, from = 0 }: { text: string; from?: number }) {
  return text.split(' ').map((word, i) => <Fragment key={`${i}${word}`}>{i > 0 && ' '}<span className="word" style={{ animationDelay: `calc(${(from + i) * 45}ms * var(--pace))` }}>{word}</span></Fragment>);
}

/** A formatted amount with the part after the point apart, so it counts on its own. */
export function Amount({ text, count }: { text: string; /** Names the number, so it counts only when it changes */ count?: string }) {
  const at = text.search(/[.,]\d\d(?!\d)/);
  const whole = at < 0 ? text : text.slice(0, at);
  const cents = at < 0 ? '' : text.slice(at, at + 3);
  if (count) return <><Count id={count} text={whole} />{cents && <small className="cents"><Count id={`${count}-cents`} text={cents} /></small>}</>;
  return at < 0 ? text : <>{whole}<small className="cents">{cents}</small>{text.slice(at + 3)}</>;
}

export function Select({
  label, value, onChange, children,
}: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <label className="select">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
    </label>
  );
}

/** Plays the way out on a lifeless copy, so the page behind answers at once. */
function leave(dialog: HTMLDialogElement) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const { left, top, width, height } = dialog.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = 'sheet-ghost';
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  const panel = document.createElement('div');
  panel.className = 'sheet-ghost__panel';
  if ('dock' in dialog.dataset) panel.dataset.dock = '';
  Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  panel.append(...[...dialog.children].map((child) => child.cloneNode(true)));
  panel.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
  panel.querySelectorAll('[popover]').forEach((element) => element.remove());
  ghost.append(panel);
  document.body.append(ghost);
  // A popover stands over everything, as the window did: over the bar at the bottom and another open window.
  if ('popover' in ghost) {
    ghost.popover = 'manual';
    try {
      ghost.showPopover();
    } catch {
      // A calendar is opening in this very moment, and the browser refuses a second one: the window just goes.
      ghost.remove();
      return;
    }
  }
  const body = panel.querySelector('.editor__body');
  if (body) body.scrollTop = dialog.querySelector('.editor__body')!.scrollTop;
  window.setTimeout(() => ghost.remove(), T_LEAVE);
}

/**
 * The keyboard of a phone covers the page without making it smaller, so a window would keep its button under the keys.
 * While the keyboard is open, the window gets the part of the screen that is still seen.
 */
function followKeyboard(dialog: HTMLDialogElement) {
  const view = window.visualViewport;
  if (!view) return;
  let last = 0;
  const update = () => {
    // Zooming in with two fingers makes the seen part smaller too, but that is no keyboard.
    const open = view.scale < 1.01 && document.documentElement.clientHeight - view.height > 120;
    dialog.toggleAttribute('data-keyboard', open);
    if (open) {
      dialog.style.setProperty('--seen-top', `${view.offsetTop}px`);
      dialog.style.setProperty('--seen-height', `${view.height}px`);
      // The room has changed: keep the field that is being typed in on the screen.
      if (view.height !== last && dialog.contains(document.activeElement)) document.activeElement!.scrollIntoView({ block: 'nearest' });
    }
    last = open ? view.height : 0;
  };
  update();
  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  return () => {
    view.removeEventListener('resize', update);
    view.removeEventListener('scroll', update);
  };
}

/** A modal: rises from the bottom on phones, sits in the middle on larger screens. */
export function Sheet({ title, action, dock, narrow, icon, note, fixed, onClose, children }: {
  title: string;
  /** A button beside the one that closes the window */
  action?: ReactNode;
  /** On a phone this window is a card in the middle of the screen, not a sheet at its bottom */
  dock?: boolean;
  /** Never wider than the window of the email */
  narrow?: boolean;
  /** Stands before the title. Such a window has no round button in the corner, but its own way out */
  icon?: ReactNode;
  /** A line under the title of a window with an icon */
  note?: ReactNode;
  /** Only its own buttons close it, not Escape or a press outside */
  fixed?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const titleId = useId();
  // On a phone such a window fills the screen, and the empty room around the card counts as outside.
  const outside = (target: EventTarget) => target === ref.current || (Boolean(dock) && (target as Element).className === 'sheet__panel');
  // A layout effect, because the way out needs the dialog while it is still on the page.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement?.closest('[data-morph]')?.getBoundingClientRect();
    if (!dialog.open) dialog.showModal();
    if (opener) {
      // Offsets, not the rectangle, because the way in may already be moving the dialog.
      const x = opener.left + opener.width / 2 - dialog.offsetLeft;
      const y = opener.top + opener.height / 2 - dialog.offsetTop;
      const reach = Math.hypot(Math.max(x, dialog.offsetWidth - x), Math.max(y, dialog.offsetHeight - y));
      dialog.style.setProperty('--from-x', `${x}px`);
      dialog.style.setProperty('--from-y', `${y}px`);
      dialog.style.setProperty('--reach', `${Math.ceil(reach)}px`);
      dialog.dataset.from = '';
    }
    return () => {
      leave(dialog);
      dialog.close();
    };
  }, []);
  useEffect(() => followKeyboard(ref.current!), []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      data-dock={dock ? '' : undefined}
      data-narrow={narrow ? '' : undefined}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!fixed) onClose();
      }}
      // A second Escape closes a dialog without asking, except where the browser knows this.
      {...(fixed ? { closedby: 'none' } : {})}
      // Close only when the press both starts and ends outside, so selecting text never closes the form.
      // An open calendar takes the first press outside for itself.
      onPointerDown={(event) => (pressedOutside.current = outside(event.target) && !ref.current!.querySelector('[popover]:popover-open'))}
      onClick={(event) => pressedOutside.current && outside(event.target) && !fixed && onClose()}
    >
      <div className="sheet__panel" onSubmit={({ currentTarget }) => requestAnimationFrame(() => comeIntoView(currentTarget.querySelector('.field__error, .form-error')))}>
        <header className="sheet__head" data-icon={icon ? '' : undefined}>
          {icon}
          <h2 id={titleId}>{title}</h2>
          {note && <p>{note}</p>}
          {action}
          {!icon && <button type="button" className="round-btn" aria-label={t('common.close')} onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>}
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** The question before anything is deleted, with its two buttons, for the foot of a window (with data-asking). */
export function AskDelete({ question, action, busy, onCancel, onDelete }: { question: string; /** What the button says instead of "Delete" */ action?: string; busy: boolean; onCancel: () => void; onDelete: () => void }) {
  const { t } = useI18n();
  return (
    <>
      <p className="editor__confirm">{question}</p>
      <Button variant="danger" busy={busy} busyLabel={t('common.deleting')} onClick={onDelete}>{action ?? t('common.delete')}</Button>
      <Button variant="line" autoFocus disabled={busy} onClick={onCancel}>{t('common.cancel')}</Button>
    </>
  );
}

/** Starts deleting what the window shows. It stands in the head of the window; the question comes after it. */
export function TrashButton({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="round-btn round-btn--danger" aria-label={label} disabled={disabled} onClick={onClick}>
      <Trash2 size={20} aria-hidden="true" />
    </button>
  );
}

/** What stands in place of a page that did not load. It has no button: the page asks again by itself (`useResource`), and at once when the network is back. */
export function LoadError({ code, onRetry }: { code: string; onRetry: () => void }) {
  const { t, error } = useI18n();
  const offline = code === 'network';
  const crashed = code === 'crashed';
  const retry = useRef(onRetry);
  useEffect(() => { retry.current = onRetry; });
  useEffect(() => {
    if (!offline) return;
    const again = () => retry.current();
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [offline]);
  return (
    <div className={offline ? 'empty failed offline' : 'empty failed'} role="alert">
      {offline ? <Signal size={40} /> : crashed ? <TriangleAlert size={40} aria-hidden="true" /> : <CloudAlert size={40} aria-hidden="true" />}
      <p>{error(code)}</p>
      {/* A page that broke does not mend itself, and an app on the home screen has no other way to load again. */}
      {crashed && <Button variant="line" onClick={onRetry}>{t('common.retry')}</Button>}
    </div>
  );
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div className="skeleton" role="status">
      <span className="sr-only">{t('common.loading')}</span>
      {Array.from({ length: rows }, (_, i) => <span key={i} />)}
    </div>
  );
}

export const FormError = ({ children }: { children: ReactNode }) => (
  <div role="alert" className="alert">{children && <p ref={comeIntoView} className="form-error">{children}</p>}</div>
);

export const Swatch = ({ color, label, checked, name, onChange }: {
  color: string; label: string; checked: boolean; name: string; onChange: () => void;
}) => (
  <label className="swatch" data-color={color}>
    <input type="radio" name={name} aria-label={label} checked={checked} onChange={onChange} />
    <span>{checked && <Check size={16} aria-hidden="true" />}</span>
  </label>
);
