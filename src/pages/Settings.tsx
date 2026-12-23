import { Check, ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react';
import { Link } from 'wouter';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CURRENCIES } from '../../shared/money';
import type { Rates, User } from '../../shared/types';
import { checkLastName, checkName, checkPassword, fullName, isLatin, isShort, LIMITS } from '../../shared/validation';
import { Button, Field, FormError, PasswordField, Select, Sheet } from '../components/ui';
import { Flag } from '../components/flags';
import { LANGUAGES, useI18n } from '../i18n';
import { currencyName, DIGITS } from '../i18n/intl';
import { api, ApiError, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { useFormat } from '../lib/format';
import { passwordKey } from '../lib/password';
import { useSession } from '../lib/session';
import { modernUzbek } from '../../shared/uzbek';
import { Avatar, EditAvatar } from '../components/Avatar';
import { INSIDE } from '../components/Back';
import { Credits } from '../components/Credits';
import { Solid } from '../components/solid';
import { useInstall, type InstallWhere } from '../lib/install';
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

/** Both parts of the name in one window. */
function EditName({ onClose }: { onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const update = useProfile();
  const [name, setName] = useState(user!.name);
  const [lastName, setLastName] = useState(user!.lastName);
  const form = useRef<HTMLFormElement>(null);
  // After the window has opened: it gives the focus to its close button first.
  useEffect(() => form.current!.querySelector<HTMLInputElement>('[name=name]')!.focus(), []);
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  const text = (field: string) => (error?.field === field ? errorText(error.code) : null);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const next = modernUzbek({ name: name.trim(), lastName: lastName.trim() });
    const problem = checkName(next.name);
    if (problem) return setError({ code: problem, field: 'name' });
    const lastProblem = checkLastName(next.lastName);
    if (lastProblem) return setError({ code: lastProblem, field: 'lastName' });
    if (next.name === user!.name && next.lastName === user!.lastName) return onClose();
    setBusy(true);
    setError(null);
    try {
      await update(next);
      onClose();
    } catch (reason) {
      setError({ code: errorCode(reason), field: reason instanceof ApiError ? reason.field : undefined });
      setBusy(false);
    }
  }

  return (
    <Sheet title={t('settings.fullName')} onClose={onClose} dock>
      <form ref={form} className="editor" onSubmit={save} noValidate>
        <div className="editor__body">
          <Field label={t('settings.firstName')} name="name" autoComplete="given-name" maxLength={LIMITS.name} value={name} error={text('name')}
            onChange={(event) => { setName(event.target.value); setError(null); }} />
          <Field label={t('settings.lastName')} name="lastName" autoComplete="family-name" maxLength={LIMITS.name} value={lastName} error={text('lastName')}
            onChange={(event) => { setLastName(event.target.value); setError(null); }} />
          <FormError>{error && !error.field ? errorText(error.code) : null}</FormError>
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
  const names = useMemo(() => currencyName(locale), [locale]);

  /** "1 USD = 12,058.04 UZS": the dearer currency goes first, so the number is easy to read. */
  const rate = () => {
    const { uzs, date } = rates.data!;
    const [one, other] = uzs[currency]! >= uzs[user!.currency]! ? [currency, user!.currency] : [user!.currency, currency];
    const value = new Intl.NumberFormat(DIGITS, { maximumFractionDigits: 2 }).format(uzs[one]! / uzs[other]!);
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
                <Flag currency={code} />
                <strong>{code}</strong>
                <span>{names(code)}</span>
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
            value={next} error={isLatin(next) ? text('next') : errorText('password_latin')} hint={isShort(next) ? t('auth.passwordHint') : undefined}
            onChange={(event) => {
              setNext(event.target.value);
              if (error?.field === 'next') setError(null);
            }} />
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

/** Asks for the password before something that cannot be undone. */
function Erase({ title, text, action, path, onDone, onClose }: { title: string; text: string; action: string; path: string; onDone: () => void; onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function erase(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!password) return setError('password_required');
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: 'DELETE', body: { key: await passwordKey(user!.email, password) } });
      onDone();
    } catch (reason) {
      setError(errorCode(reason));
      setBusy(false);
    }
  }
  return (
    <Sheet title={title} onClose={onClose} dock>
      <form className="editor" onSubmit={erase} noValidate>
        <div className="editor__body">
          <p>{text}</p>
          <PasswordField label={t('settings.deleteConfirm')} name="confirm" autoComplete="current-password" autoFocus value={password}
            maxLength={LIMITS.passwordMax} error={error ? errorText(error) : null} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <footer className="editor__foot">
          <Button variant="line" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="danger" className="grow" busy={busy} busyLabel={t('common.deleting')}>{action}</Button>
        </footer>
      </form>
    </Sheet>
  );
}

function DeleteAccount({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { setUser } = useSession();
  return <Erase title={t('settings.deleteAccount')} text={t('settings.deleteText')} action={t('settings.deleteForever')} path="/me" onDone={() => setUser(null)} onClose={onClose} />;
}

/** All records and cards go; the account stays. */
function ClearData({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { changed, notify } = useData();
  const done = () => {
    changed();
    notify(t('settings.cleared'));
    onClose();
  };
  return <Erase title={t('settings.clearData')} text={t('settings.clearText')} action={t('settings.clearData')} path="/me/data" onDone={done} onClose={onClose} />;
}

/** How to install the app where the browser does not let a site ask for it. */
const INSTALL_STEPS = { apple: 'settings.installApple', other: 'settings.installOther', mac: 'settings.installMac', computer: 'settings.installDesktop' } as const;
const installLabel = (where: InstallWhere) => (where === 'mac' || where === 'computer' ? 'settings.installComputer' : 'settings.install');

function InstallHelp({ where, onClose }: { where: InstallWhere; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Sheet title={t(installLabel(where))} onClose={onClose}>
      <ol className="steps">
        {t(INSTALL_STEPS[where]).split('\n').map((step) => <li key={step}>{step}</li>)}
      </ol>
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

const arrow = <ChevronRight className="settings__arrow" size={18} strokeWidth={1.75} aria-hidden="true" />;

/** Cards of rows. Whatever needs typing opens in its own window. */
export function Settings() {
  const { t, error: errorText, locale } = useI18n();
  const { user } = useSession();
  const { choice } = useTheme();
  const update = useProfile();
  const [open, setOpen] = useState<'currency' | 'password' | 'recovery' | 'install' | 'clear' | null>(null);
  const install = useInstall();
  const out = useSignOut();
  const [saveError, setError] = useState<string | null>(null);
  const error = saveError ?? out.error;
  const close = () => setOpen(null);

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
      <header className="page-head"><h1>{t('settings.title')}</h1><p>{t('settings.lead')}</p></header>
      <FormError>{error ? errorText(error) : null}</FormError>
      <ul className="settings__group">
        <li>
          <Link href="/account" state={INSIDE} className="settings__profile">
            <Avatar user={user!} />
            <span className="settings__who">
              <strong>{fullName(user!)}</strong>
              <span><Solid name="mail" size={14} /><span>{user!.email}</span></span>
            </span>
            {arrow}
          </Link>
        </li>
        <li><button type="button" onClick={() => setOpen('currency')}><Solid name="coin" /><span>{t('settings.currency')}</span><span className="settings__value">{user!.currency}</span>{arrow}</button></li>
      </ul>
      <ul className="settings__group">
        <li><button type="button" onClick={() => setOpen('password')}><Solid name="lock" /><span>{t('settings.password')}</span>{arrow}</button></li>
        <li><button type="button" onClick={() => setOpen('recovery')}><Solid name="key" /><span>{t('recovery.code')}</span><span className="settings__value">{t(user!.recovery ? 'recovery.on' : 'recovery.off')}</span>{arrow}</button></li>
      </ul>
      <ul className="settings__group">
        <li>
          <PickRow icon={<Solid name="theme" />} label={t('settings.theme')} value={choice} onChange={(value) => setTheme(value as Theme)}>
            <option value="system">{t('settings.system')}</option>
            <option value="light">{t('settings.light')}</option>
            <option value="dark">{t('settings.dark')}</option>
          </PickRow>
        </li>
        <li>
          <PickRow icon={<Solid name="language" />} label={t('settings.language')} value={locale} onChange={(value) => void change({ locale: value })}>
            {Object.entries(LANGUAGES).map(([code, { label }]) => <option key={code} value={code}>{label}</option>)}
          </PickRow>
        </li>
        <li><Link href="/privacy" state={INSIDE}><Solid name="shield" /><span>{t('privacy.title')}</span>{arrow}</Link></li>
        {user!.admin === 1 && <li><Link href="/admin"><Solid name="monitor" /><span>{t('admin.title')}</span>{arrow}</Link></li>}
      </ul>
      {install.offered && (
        <ul className="settings__group">
          <li><button type="button" onClick={async () => { if (!(await install.ask())) setOpen('install'); }}><Solid name="addToHome" /><span>{t(installLabel(install.where))}</span>{arrow}</button></li>
        </ul>
      )}
      <ul className="settings__group">
        <li><button type="button" onClick={() => setOpen('clear')}><Solid name="trash" /><span>{t('settings.clearData')}</span>{arrow}</button></li>
        <li className="settings__out"><button type="button" disabled={out.busy} onClick={out.signOut}><Solid name="signOut" /><span>{t('settings.signOut')}</span>{arrow}</button></li>
      </ul>
      <Credits inPage />
      {open === 'currency' && <EditCurrency onClose={close} />}
      {open === 'password' && <ChangePassword onClose={close} />}
      {open === 'recovery' && <NewRecoveryCode onClose={close} />}
      {open === 'clear' && <ClearData onClose={close} />}
      {open === 'install' && <InstallHelp where={install.where} onClose={close} />}
    </div>
  );
}

/** Who the person is: the icon, the name and the email, and the way to erase it all. */
export function Account() {
  const { t } = useI18n();
  const { user } = useSession();
  const update = useProfile();
  const [open, setOpen] = useState<'avatar' | 'name' | 'delete' | null>(null);
  const close = () => setOpen(null);

  return (
    <div className="settings account">
      <header className="page-head">
        <Link href="/settings" className="round-btn account__back" aria-label={t('common.back')}><ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" /></Link>
        <h1>{t('settings.manage')}</h1>
      </header>
      <div className="account__icon">
        <Avatar user={user!} />
        <button type="button" className="account__change" onClick={() => setOpen('avatar')}>{t('avatar.change')}</button>
      </div>
      <ul className="settings__group account__facts">
        <li><button type="button" onClick={() => setOpen('name')}><span><small>{t('settings.fullName')}</small>{fullName(user!)}</span>{arrow}</button></li>
        <li><div><span><small>{t('auth.email')}</small>{user!.email}</span></div></li>
      </ul>
      <button type="button" className="account__delete" onClick={() => setOpen('delete')}>{t('settings.deleteAccount')}</button>
      {open === 'avatar' && <EditAvatar user={user!} onSave={(avatar) => update({ avatar })} onClose={close} />}
      {open === 'name' && <EditName onClose={close} />}
      {open === 'delete' && <DeleteAccount onClose={close} />}
    </div>
  );
}
