import { Check, ChevronRight, ChevronsUpDown, CircleDollarSign, Contrast, KeyRound, Languages, LockKeyhole, LogOut, Pencil, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { Link } from 'wouter';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { CURRENCIES } from '../../shared/money';
import type { Rates, User } from '../../shared/types';
import { checkName, checkPassword, LIMITS } from '../../shared/validation';
import { Button, Field, FormError, PasswordField, Select, Sheet } from '../components/ui';
import { LANGUAGES, useI18n } from '../i18n';
import { api, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { useFormat } from '../lib/format';
import { passwordKey } from '../lib/password';
import { useSession } from '../lib/session';
import { Avatar, EditAvatar } from '../components/Avatar';
import { INSIDE } from '../components/Back';
import { Credits } from '../components/Credits';
import { setTheme, useTheme, type Theme } from '../lib/theme';
import { useSignOut } from '../lib/useSignOut';

/** Saves a change to the profile and shows it everywhere. */
function useProfile() {
  const { t } = useI18n();
  const { setUser } = useSession();
  const { notify, changed } = useData();
  return async (body: Partial<User>, message = t('common.saved')) => {
    const data = await api<{ user: User }>('/me', { method: 'PATCH', body });
    setUser(data.user);
    changed();
    notify(message);
  };
}

function EditName({ onClose }: { onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const update = useProfile();
  const [name, setName] = useState(user!.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const problem = checkName(name.trim());
    if (problem) return setError(problem);
    if (name.trim() === user!.name) return onClose();
    setBusy(true);
    setError(null);
    try {
      await update({ name: name.trim() });
      onClose();
    } catch (reason) {
      setError(errorCode(reason));
      setBusy(false);
    }
  }

  return (
    <Sheet title={t('settings.fullName')} onClose={onClose} dock>
      <form className="editor" onSubmit={save} noValidate>
        <div className="editor__body">
          <Field label={t('settings.fullName')} name="name" autoComplete="name" autoFocus maxLength={LIMITS.name} value={name} error={error ? errorText(error) : null}
            onChange={(event) => setName(event.target.value)} />
        </div>
        <footer className="editor__foot">
          <Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('common.save')}</Button>
        </footer>
      </form>
    </Sheet>
  );
}

/** Another currency converts every record; the rate is shown before saving. */
function EditCurrency({ onClose }: { onClose: () => void }) {
  const { t, locale, error: errorText } = useI18n();
  const { user } = useSession();
  const update = useProfile();
  const [currency, setCurrency] = useState(user!.currency);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const format = useFormat();
  const rates = useResource<Rates>('/me/rates', 0);
  const names = useMemo(() => new Intl.DisplayNames(locale, { type: 'currency' }), [locale]);

  /** "1 USD = 12,058.04 UZS": the dearer currency goes first, so the number is easy to read. */
  const rate = () => {
    const { uzs, date } = rates.data!;
    const [one, other] = uzs[currency]! >= uzs[user!.currency]! ? [currency, user!.currency] : [user!.currency, currency];
    const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(uzs[one]! / uzs[other]!);
    return <><strong>1 {one} = {value} {other}</strong> <span>{format.shortDay(date)}</span></>;
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (currency === user!.currency) return onClose();
    setBusy(true);
    setError(null);
    try {
      await update({ currency }, t('settings.currencyChanged', { currency }));
      onClose();
    } catch (reason) {
      setError(errorCode(reason));
      setBusy(false);
    }
  }

  return (
    <Sheet title={t('settings.currency')} onClose={onClose} dock>
      <form className="editor" onSubmit={save} noValidate>
        <div className="editor__body currencies">
          <p>{t('settings.currencyHint')}</p>
          <div className="currencies__rate" aria-live="polite">
            {error || rates.error ? <FormError>{errorText(error ?? rates.error!)}</FormError> : <p>{currency === user!.currency ? <><strong>{currency}</strong> <span>{t('settings.currencyNow')}</span></> : rates.data ? rate() : '\u00a0'}</p>}
          </div>
          <fieldset>
            <legend className="sr-only">{t('settings.currency')}</legend>
            {Object.keys(CURRENCIES).map((code) => (
              <label key={code}>
                <input type="radio" name="currency" value={code} checked={code === currency} onChange={() => { setCurrency(code); setError(null); }} />
                <strong>{code}</strong>
                <span>{names.of(code)}</span>
                <Check size={18} strokeWidth={2.25} aria-hidden="true" />
              </label>
            ))}
          </fieldset>
        </div>
        <footer className="editor__foot">
          <Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('common.save')}</Button>
        </footer>
      </form>
    </Sheet>
  );
}

function ChangePassword({ onClose }: { onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const { notify } = useData();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<{ code: string; field: 'current' | 'next' | 'form' } | null>(null);
  const [busy, setBusy] = useState(false);
  const text = (field: string) => (error?.field === field ? errorText(error.code) : null);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!current) return setError({ code: 'password_required', field: 'current' });
    const problem = checkPassword(next);
    if (problem) return setError({ code: problem, field: 'next' });
    setBusy(true);
    setError(null);
    try {
      const [key, newKey] = await Promise.all([passwordKey(user!.email, current), passwordKey(user!.email, next)]);
      await api('/me/password', { method: 'POST', body: { key, newKey } });
      notify(t('settings.passwordChanged'));
      onClose();
    } catch (reason) {
      const code = errorCode(reason);
      setError({ code, field: code === 'wrong_password' ? 'current' : 'form' });
      setBusy(false);
    }
  }

  return (
    <Sheet title={t('settings.password')} onClose={onClose} dock>
      <form className="editor" onSubmit={save} noValidate>
        <div className="editor__body">
          <input type="text" name="username" autoComplete="username" value={user!.email} readOnly hidden />
          <PasswordField label={t('settings.currentPassword')} name="current" autoComplete="current-password" autoFocus maxLength={LIMITS.passwordMax}
            value={current} error={text('current')} onChange={(event) => setCurrent(event.target.value)} />
          <PasswordField label={t('settings.newPassword')} name="next" autoComplete="new-password" maxLength={LIMITS.passwordMax}
            value={next} error={text('next')} hint={t('auth.passwordHint')} onChange={(event) => setNext(event.target.value)} />
          <FormError>{text('form')}</FormError>
        </div>
        <footer className="editor__foot">
          <Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('settings.changePassword')}</Button>
        </footer>
      </form>
    </Sheet>
  );
}

/** The password is asked for again, so an unlocked phone is not enough to take the account over. */
function NewRecoveryCode({ onClose }: { onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user, setUser, setCode } = useSession();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function make(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!password) return setError('password_required');
    setBusy(true);
    setError(null);
    try {
      const { code } = await api<{ code: string }>('/me/recovery', { method: 'POST', body: { key: await passwordKey(user!.email, password) } });
      onClose();
      setUser({ ...user!, recovery: 1 });
      setCode(code);
    } catch (reason) {
      setError(errorCode(reason));
      setBusy(false);
    }
  }
  return (
    <Sheet title={t('recovery.code')} onClose={onClose} dock>
      <form className="editor" onSubmit={make} noValidate>
        <div className="editor__body">
          <p>{t(user!.recovery ? 'recovery.replaceText' : 'recovery.makeText')}</p>
          <PasswordField label={t('settings.currentPassword')} name="current" autoComplete="current-password" autoFocus value={password}
            maxLength={LIMITS.passwordMax} error={error ? errorText(error) : null} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <footer className="editor__foot">
          <Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('recovery.make')}</Button>
        </footer>
      </form>
    </Sheet>
  );
}

function DeleteAccount({ onClose }: { onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user, setUser } = useSession();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function remove(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!password) return setError('password_required');
    setBusy(true);
    setError(null);
    try {
      await api('/me', { method: 'DELETE', body: { key: await passwordKey(user!.email, password) } });
      setUser(null);
    } catch (reason) {
      setError(errorCode(reason));
      setBusy(false);
    }
  }
  return (
    <Sheet title={t('settings.deleteAccount')} onClose={onClose} dock>
      <form className="editor" onSubmit={remove} noValidate>
        <div className="editor__body">
          <p>{t('settings.deleteText')}</p>
          <PasswordField label={t('settings.deleteConfirm')} name="confirm" autoComplete="current-password" autoFocus value={password}
            maxLength={LIMITS.passwordMax} error={error ? errorText(error) : null} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <footer className="editor__foot">
          <Button variant="line" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="danger" className="grow" busy={busy} busyLabel={t('common.deleting')}>{t('settings.deleteForever')}</Button>
        </footer>
      </form>
    </Sheet>
  );
}

/** A row with the current value on the right. The whole row opens the list. */
function PickRow({ icon, label, value, onChange, children }: {
  icon: ReactNode; label: string; value: string; onChange: (value: string) => void; children: ReactNode;
}) {
  return (
    <div className="pick">
      {icon}
      <span aria-hidden="true">{label}</span>
      <Select label={label} value={value} onChange={onChange}>{children}</Select>
      <ChevronsUpDown className="pick__arrows" size={16} strokeWidth={1.75} aria-hidden="true" />
    </div>
  );
}

/** Small groups of rows. Whatever needs typing opens in its own window. */
export function Settings() {
  const { t, error: errorText, locale } = useI18n();
  const { user } = useSession();
  const { choice } = useTheme();
  const update = useProfile();
  const [open, setOpen] = useState<'avatar' | 'currency' | 'name' | 'password' | 'recovery' | 'delete' | null>(null);
  const out = useSignOut();
  const [saveError, setError] = useState<string | null>(null);
  const error = saveError ?? out.error;
  const close = () => setOpen(null);
  const arrow = <ChevronRight className="settings__arrow" size={18} strokeWidth={1.75} aria-hidden="true" />;
  const icon = { size: 20, strokeWidth: 1.75, 'aria-hidden': true } as const;

  async function change(body: Partial<User>) {
    setError(null);
    try {
      await update(body);
    } catch (reason) {
      setError(errorCode(reason));
    }
  }

  return (
    <div className="settings">
      <header className="page-head"><h1>{t('settings.title')}</h1></header>
      <FormError>{error ? errorText(error) : null}</FormError>
      <div className="settings__group settings__profile">
        <button type="button" className="settings__avatar" aria-label={t('avatar.title')} onClick={() => setOpen('avatar')}>
          <Avatar user={user!} />
          <i aria-hidden="true"><Pencil size={11} strokeWidth={2.25} /></i>
        </button>
        <span className="settings__who">
          <strong>{user!.name}</strong>
          <span>{user!.email}</span>
        </span>
      </div>
      <ul className="settings__group">
        <li data-color="teal"><button type="button" onClick={() => setOpen('name')}><UserRound {...icon} /><span>{t('settings.fullName')}</span><span className="settings__value">{user!.name}</span>{arrow}</button></li>
        <li data-color="sky"><button type="button" onClick={() => setOpen('password')}><LockKeyhole {...icon} /><span>{t('settings.password')}</span>{arrow}</button></li>
        <li data-color="coral"><button type="button" onClick={() => setOpen('recovery')}><KeyRound {...icon} /><span>{t('recovery.code')}</span><span className="settings__value">{t(user!.recovery ? 'recovery.on' : 'recovery.off')}</span>{arrow}</button></li>
        <li data-color="violet">
          <PickRow icon={<Contrast {...icon} />} label={t('settings.theme')} value={choice} onChange={(value) => setTheme(value as Theme)}>
            <option value="system">{t('settings.system')}</option>
            <option value="light">{t('settings.light')}</option>
            <option value="dark">{t('settings.dark')}</option>
          </PickRow>
        </li>
        {Object.keys(LANGUAGES).length > 1 && (
          <li data-color="amber">
            <PickRow icon={<Languages {...icon} />} label={t('settings.language')} value={locale} onChange={(value) => void change({ locale: value })}>
              {Object.entries(LANGUAGES).map(([code, { label }]) => <option key={code} value={code}>{label}</option>)}
            </PickRow>
          </li>
        )}
        <li data-color="amber"><button type="button" onClick={() => setOpen('currency')}><CircleDollarSign {...icon} /><span>{t('settings.currency')}</span><span className="settings__value">{user!.currency}</span>{arrow}</button></li>
        <li data-color="green"><Link href="/privacy" state={INSIDE}><ShieldCheck {...icon} /><span>{t('privacy.title')}</span>{arrow}</Link></li>
      </ul>
      <ul className="settings__group">
        <li><button type="button" disabled={out.busy} onClick={out.signOut}><LogOut {...icon} /><span>{t('settings.signOut')}</span></button></li>
        <li className="settings__delete"><button type="button" onClick={() => setOpen('delete')}><Trash2 {...icon} /><span>{t('settings.deleteAccount')}</span>{arrow}</button></li>
      </ul>
      <Credits inPage />
      {open === 'avatar' && <EditAvatar user={user!} onSave={(avatar) => update({ avatar })} onClose={close} />}
      {open === 'currency' && <EditCurrency onClose={close} />}
      {open === 'name' && <EditName onClose={close} />}
      {open === 'password' && <ChangePassword onClose={close} />}
      {open === 'recovery' && <NewRecoveryCode onClose={close} />}
      {open === 'delete' && <DeleteAccount onClose={close} />}
    </div>
  );
}
