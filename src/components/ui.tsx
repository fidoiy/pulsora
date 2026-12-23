import { Check, Eye, EyeOff } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useI18n } from '../i18n';

export function Button({
  variant = 'solid', busy, busyLabel, children, className = '', ...props
}: ComponentProps<'button'> & { variant?: 'solid' | 'line' | 'danger' | 'quiet'; busy?: boolean; busyLabel?: string }) {
  return (
    <button type="button" className={`btn btn--${variant} ${className}`} disabled={busy} aria-busy={busy || undefined} {...props}>
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

type FieldProps = ComponentProps<'input'> & { label: string; error?: string | null; hint?: string; trailing?: ReactNode };

export function Field({ label, error, hint, trailing, ...props }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field__box">
        <input id={id} aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} {...props} />
        {trailing}
      </div>
      {note && <p id={`${id}-note`} className={error ? 'field__error' : 'field__hint'}>{note}</p>}
    </div>
  );
}

export function PasswordField(props: Omit<FieldProps, 'type' | 'trailing'>) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  return (
    <Field
      {...props}
      type={visible ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      trailing={
        <button type="button" className="field__action" aria-label={t(visible ? 'auth.hide' : 'auth.show')} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={20} strokeWidth={1.75} /> : <Eye size={20} strokeWidth={1.75} />}
        </button>
      }
    />
  );
}

/** One choice out of a few, always visible. Real radio buttons, so arrow keys work. */
export function Segmented<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const name = useId();
  return (
    <fieldset className="segmented" style={{ '--count': options.length, '--index': options.findIndex((o) => o.value === value) } as object}>
      <legend className="sr-only">{label}</legend>
      <span className="segmented__thumb" aria-hidden="true" />
      {options.map((option) => (
        <label key={option.value}>
          <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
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
  Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  panel.append(...[...dialog.children].map((child) => child.cloneNode(true)));
  panel.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
  panel.querySelectorAll('[popover]').forEach((element) => element.remove());
  ghost.append(panel);
  document.body.append(ghost);
  const body = panel.querySelector('.editor__body');
  if (body) body.scrollTop = dialog.querySelector('.editor__body')!.scrollTop;
  window.setTimeout(() => ghost.remove(), 220);
}

/** A modal: rises from the bottom on phones, sits in the middle on larger screens. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const titleId = useId();
  // A layout effect, because the way out needs the dialog while it is still on the page.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => {
      leave(dialog);
      dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Close only when the press both starts and ends outside, so selecting text never closes the form.
      // An open calendar takes the first press outside for itself.
      onPointerDown={(event) => (pressedOutside.current = event.target === ref.current && !ref.current!.querySelector('[popover]:popover-open'))}
      onClick={(event) => pressedOutside.current && event.target === ref.current && onClose()}
    >
      <div className="sheet__panel">
        <header className="sheet__head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="round-btn" aria-label={t('common.close')} onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function LoadError({ code, onRetry }: { code: string; onRetry: () => void }) {
  const { t, error } = useI18n();
  return (
    <div className="empty" role="alert">
      <p>{error(code)}</p>
      <Button variant="line" onClick={onRetry}>{t('common.retry')}</Button>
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
  <div role="alert" className="alert">{children && <p className="form-error">{children}</p>}</div>
);

export const Swatch = ({ color, label, checked, name, onChange }: {
  color: string; label: string; checked: boolean; name: string; onChange: () => void;
}) => (
  <label className="swatch" data-color={color}>
    <input type="radio" name={name} aria-label={label} checked={checked} onChange={onChange} />
    <span>{checked && <Check size={16} strokeWidth={2.5} aria-hidden="true" />}</span>
  </label>
);
