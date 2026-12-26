import {
  Bell, Camera, Check, ChevronRight, ChevronsUpDown, CircleDollarSign, Languages, Laptop, LockKeyhole, LogOut, Mail, Monitor, MonitorSmartphone, ShieldCheck, Smartphone, Tablet, ShieldUser, Moon, ClipboardCheck, Trash2, TriangleAlert, UserRound,
} from 'lucide-react';
import { Link } from 'wouter';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { toDateString } from '../../shared/dates';
import { DEVICES_MAX, type Device } from '../../shared/devices';
import { CURRENCIES } from '../../shared/money';
import type { Rates, User } from '../../shared/types';
import { checkLastName, checkName, checkPassword, isLatin, isShort, LIMITS } from '../../shared/validation';
import { AskDelete, Button, Field, FormError, LoadError, PasswordField, Select, Sheet, Skeleton, TrashButton } from '../components/ui';
import { Flag } from '../components/flags';
import { LANGUAGES, useI18n } from '../i18n';
import { currencyName, DIGITS } from '../i18n/intl';
import { api, ApiError, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { clock, useFormat } from '../lib/format';
import { passwordKey } from '../lib/password';
import { pushAble, usePush } from '../lib/push';
import { squarePhoto } from '../lib/photo';
import { useSession } from '../lib/session';
import { Avatar } from '../components/Avatar';
import { PageBack } from '../components/Back';
import { FullName, VerifyEmail } from '../components/Verified';
import { Credits } from '../components/Credits';
import { isApple, isInstalledApp, useInstall, type InstallWhere } from '../lib/install';
import { setTheme, useTheme, type Theme } from '../lib/theme';
import { useSignOut } from '../lib/useSignOut';

/** One change at a time: every answer holds the whole person, and a late older one would undo the newer on the screen. */
let lastChange: Promise<unknown> = Promise.resolve();

/** Saves a change to the profile and shows it everywhere. */
function useProfile() {
  const { t } = useI18n();
  const { setUser } = useSession();
  const { notify, changed } = useData();
  return async (body: Partial<User>, message = t('common.saved')) => {
    const turn = lastChange.then(() => api<{ user: User }>('/me', { method: 'PATCH', body }));
    lastChange = turn.catch(() => {});
    setUser((await turn).user);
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
    const next = { name: name.trim(), lastName: lastName.trim() };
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
                <Check size={20} aria-hidden="true" />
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

/** Asks for the password before something that cannot be undone. Whoever came with Google and has none is only asked. */
function Erase({ title, text, action, path, onDone, onClose }: { title: string; text: string; action: string; path: string; onDone: () => void; onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const noPassword = Boolean(user!.noPassword);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function erase(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!password && !noPassword) return setError('password_required');
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: 'DELETE', body: noPassword ? {} : { key: await passwordKey(user!.email, password) } });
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
          {noPassword ? <FormError>{error ? errorText(error) : null}</FormError> : <PasswordField label={t('settings.deleteConfirm')} name="confirm" autoComplete="current-password" autoFocus value={password}
            maxLength={LIMITS.passwordMax} error={error ? errorText(error) : null} onChange={(event) => setPassword(event.target.value)} />}
        </div>
        <footer className="editor__foot">
          <Button type="submit" variant="danger" className="grow" busy={busy} busyLabel={t('common.deleting')}>{action}</Button>
          <Button variant="line" onClick={onClose}>{t('common.cancel')}</Button>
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

function InstallHelp({ where, title, lead, onClose }: { where: InstallWhere; title?: string; /** Why it is needed */ lead?: string; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Sheet title={title ?? t(installLabel(where))} onClose={onClose}>
      {lead && <p className="steps__lead">{lead}</p>}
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
      <ChevronsUpDown className="pick__arrows" size={16} aria-hidden="true" />
    </div>
  );
}

/** iPhones and iPads allow notifications only to an app on the home screen. */
const pushAfterInstall = !pushAble && isApple && !isInstalledApp;

const arrow = <ChevronRight className="settings__arrow" size={16} aria-hidden="true" />;

/** Cards of rows. Whatever needs typing opens in its own window. */
export function Settings() {
  const { t, error: errorText, locale } = useI18n();
  const { user } = useSession();
  const { choice } = useTheme();
  const update = useProfile();
  const [open, setOpen] = useState<'currency' | 'password' | 'install' | 'push' | 'clear' | null>(null);
  const install = useInstall();
  const push = usePush(user!.id);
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
      <header className="page-head"><h1>{t('settings.title')}</h1></header>
      <FormError>{error ? errorText(error) : null}</FormError>
      <ul className="settings__group">
        <li>
          <Link href="/account" className="settings__profile">
            <Avatar user={user} />
            <span className="settings__who">
              <strong><FullName person={user!} /></strong>
              <span><Mail size={16} aria-hidden="true" /><span>{user!.email}</span></span>
            </span>
            {!user!.verified && <TriangleAlert className="unverified" size={20} role="img" aria-label={t('admin.unverified')} />}
            {arrow}
          </Link>
        </li>
        <li><button type="button" onClick={() => setOpen('currency')}><CircleDollarSign size={20} data-color="green" aria-hidden="true" /><span>{t('settings.currency')}</span><span className="settings__value">{user!.currency}</span>{arrow}</button></li>
        {(pushAble || pushAfterInstall) && (
          <li>
            {pushAfterInstall
              ? <button type="button" onClick={() => setOpen('push')}><Bell size={20} data-color="coral" aria-hidden="true" /><span>{t('push.title')}</span>{arrow}</button>
              : (
                <button type="button" role="switch" aria-checked={push.on} disabled={push.busy} onClick={async () => { setError(null); setError(await push.toggle().catch(errorCode)); }}>
                  <Bell size={20} data-color="coral" aria-hidden="true" /><span>{t('push.title')}</span><i className="switch" aria-hidden="true" />
                </button>
              )}
          </li>
        )}
        <li><Link href="/plans"><ClipboardCheck size={20} data-color="amber" aria-hidden="true" /><span>{t('plans.title')}</span>{arrow}</Link></li>
      </ul>
      {!user!.noPassword && <ul className="settings__group">
        <li><button type="button" onClick={() => setOpen('password')}><LockKeyhole size={20} data-color="blue" aria-hidden="true" /><span>{t('settings.password')}</span>{arrow}</button></li>
      </ul>}
      <ul className="settings__group">
        <li>
          <PickRow icon={<Moon size={20} data-color="violet" aria-hidden="true" />} label={t('settings.theme')} value={choice} onChange={(value) => setTheme(value as Theme)}>
            <option value="system">{t('settings.system')}</option>
            <option value="light">{t('settings.light')}</option>
            <option value="dark">{t('settings.dark')}</option>
          </PickRow>
        </li>
        <li>
          <PickRow icon={<Languages size={20} data-color="sky" aria-hidden="true" />} label={t('settings.language')} value={locale} onChange={(value) => void change({ locale: value })}>
            {Object.entries(LANGUAGES).map(([code, { label }]) => <option key={code} value={code}>{label}</option>)}
          </PickRow>
        </li>
        <li><Link href="/privacy"><ShieldCheck size={20} data-color="teal" aria-hidden="true" /><span>{t('privacy.title')}</span>{arrow}</Link></li>
        {user!.admin === 1 && <li><Link href="/admin"><ShieldUser size={20} data-color="pink" aria-hidden="true" /><span>{t('admin.title')}</span>{arrow}</Link></li>}
      </ul>
      {install.offered && (
        <ul className="settings__group">
          <li><button type="button" onClick={async () => { if (!(await install.ask())) setOpen('install'); }}><MonitorSmartphone size={20} data-color="sky" aria-hidden="true" /><span>{t(installLabel(install.where))}</span></button></li>
        </ul>
      )}
      <ul className="settings__group">
        <li><button type="button" onClick={() => setOpen('clear')}><Trash2 size={20} data-color="coral" aria-hidden="true" /><span>{t('settings.clearData')}</span>{arrow}</button></li>
        <li className="settings__out"><button type="button" disabled={out.busy} onClick={out.signOut}><LogOut size={20} aria-hidden="true" /><span>{t('settings.signOut')}</span>{arrow}</button></li>
      </ul>
      <Credits inPage />
      {open === 'currency' && <EditCurrency onClose={close} />}
      {open === 'password' && <ChangePassword onClose={close} />}
      {open === 'clear' && <ClearData onClose={close} />}
      {open === 'install' && <InstallHelp where={install.where} onClose={close} />}
      {open === 'push' && <InstallHelp where="apple" title={t('push.title')} lead={t('push.apple')} onClose={close} />}
    </div>
  );
}

/** Changes the photo of the account, or takes it away. */
function usePhoto() {
  const { t } = useI18n();
  const { setUser } = useSession();
  const { notify } = useData();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(file: File | null) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ user: User }>('/me/photo', file ? { method: 'PUT', body: { photo: await squarePhoto(file) } } : { method: 'DELETE' });
      setUser(data.user);
      notify(t(file ? 'common.saved' : 'settings.photoDeleted'));
    } catch (reason) {
      setError(errorCode(reason));
    }
    setBusy(false);
  }

  return { save, busy, error };
}

/** How each kind of device looks */
const LOOKS: [RegExp, typeof Monitor, string][] = [[/^iPhone/, Smartphone, 'sky'], [/^iPad/, Tablet, 'sky'], [/^Android/, Smartphone, 'green'], [/^Mac/, Laptop, 'violet'], [/^(Windows|Linux|ChromeOS)/, Monitor, 'teal'], [/^/, MonitorSmartphone, 'slate']];

/** Where the person is signed in. Any device but this one can be taken away, after a question. */
function Devices({ onClose }: { onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { notify } = useData();
  const format = useFormat();
  const { data, error, reload } = useResource<{ devices: Device[] }>('/me/devices', 0);
  const [chosen, setChosen] = useState<Device | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameOf = (device: Device) => device.name || t('devices.unknown');
  async function remove(device: Device) {
    setBusy(true);
    setProblem(null);
    try {
      await api(`/me/devices/${device.id}`, { method: 'DELETE' });
      notify(t('devices.removed'));
      reload();
      setChosen(null);
    } catch (reason) {
      setProblem(errorCode(reason));
    }
    setBusy(false);
  }
  if (chosen) {
    return (
      <Sheet key="remove" title={t('devices.remove')} onClose={onClose} dock>
        <div className="editor">
          <FormError>{problem ? errorText(problem) : null}</FormError>
          <footer className="editor__foot" data-asking>
            <AskDelete question={t('devices.confirm', { name: nameOf(chosen) })} busy={busy} onCancel={() => { setProblem(null); setChosen(null); }} onDelete={() => void remove(chosen)} />
          </footer>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet key="list" title={t('devices.title')} onClose={onClose}>
      <div className="devices">
        {data ? (
          <ul>
            {data.devices.map((device) => {
              const [, Icon, color] = LOOKS.find(([kind]) => kind.test(device.name))!;
              const at = new Date(device.seenAt);
              return (
                <li key={device.id}>
                  <span className="devices__icon" data-color={color}><Icon size={24} aria-hidden="true" /></span>
                  <span className="devices__text">
                    <strong>{nameOf(device)}</strong>
                    <small data-here={device.here || undefined}>{device.here ? t('devices.here') : `${format.day(toDateString(at))} • ${clock(at)}`}</small>
                  </span>
                  {!device.here && <TrashButton label={`${t('devices.remove')} ${nameOf(device)}`} onClick={() => setChosen(device)} />}
                </li>
              );
            })}
          </ul>
        ) : error ? <LoadError code={error} onRetry={reload} /> : <Skeleton rows={3} />}
        {data && <p>{t('devices.limit', { count: DEVICES_MAX })}</p>}
      </div>
    </Sheet>
  );
}

/** Who the person is: the photo, and under it the name, which a press changes, and the email. */
export function Account() {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const { notify } = useData();
  const [open, setOpen] = useState<'name' | 'verify' | 'devices' | 'photo' | 'delete' | null>(null);
  const photo = usePhoto();
  const input = useRef<HTMLInputElement>(null);
  const close = () => setOpen(null);

  return (
    <div className="settings account">
      <header className="page-head page-head--icon">
        <PageBack />
        <h1>{t('settings.manage')}</h1>
      </header>
      <div className="account__icon">
        <button type="button" className="account__photo" aria-label={t(user!.photo ? 'settings.photoChange' : 'settings.photoAdd')} disabled={photo.busy} aria-busy={photo.busy || undefined} onClick={() => input.current!.click()}>
          <Avatar user={user} />
          <span><Camera size={16} aria-hidden="true" /></span>
        </button>
        <input ref={input} type="file" accept="image/*" hidden aria-label={t('settings.photoAdd')} onChange={(event) => {
          const file = event.target.files?.[0];
          // The same file may be chosen again.
          event.target.value = '';
          if (file) void photo.save(file);
        }} />
        <FormError>{photo.error ? errorText(photo.error) : null}</FormError>
      </div>
      <ul className="settings__group account__facts">
        <li><button type="button" onClick={() => setOpen('name')}><UserRound size={20} data-color="violet" aria-hidden="true" /><span><span className="sr-only">{t('settings.fullName')} </span><FullName person={user!} /></span>{arrow}</button></li>
        <li><div><Mail size={20} data-color="sky" aria-hidden="true" /><span><span className="sr-only">{t('auth.email')} </span>{user!.email}</span></div></li>
        {!user!.verified && <li><button type="button" onClick={() => setOpen('verify')}><TriangleAlert className="unverified" size={20} aria-hidden="true" /><span>{t('verify.title')}</span>{arrow}</button></li>}
        <li><button type="button" onClick={() => setOpen('devices')}><MonitorSmartphone size={20} data-color="teal" aria-hidden="true" /><span>{t('devices.title')}</span>{arrow}</button></li>
      </ul>
      {user!.photo && <ul className="settings__group"><li><button type="button" disabled={photo.busy} onClick={() => setOpen('photo')}><Trash2 size={20} data-color="coral" aria-hidden="true" /><span>{t('settings.photoDelete')}</span></button></li></ul>}
      <button type="button" className="account__delete" onClick={() => setOpen('delete')}>{t('settings.deleteAccount')}</button>
      {open === 'name' && <EditName onClose={close} />}
      {open === 'verify' && <VerifyEmail onDone={() => notify(t('verify.ok'))} onClose={close} />}
      {open === 'devices' && <Devices onClose={close} />}
      {open === 'photo' && (
        <Sheet title={t('settings.photoDelete')} onClose={close} dock>
          <div className="editor"><footer className="editor__foot" data-asking>
            <AskDelete question={t('settings.confirmPhoto')} busy={photo.busy} onCancel={close} onDelete={() => void photo.save(null).then(close)} />
          </footer></div>
        </Sheet>
      )}
      {open === 'delete' && <DeleteAccount onClose={close} />}
    </div>
  );
}
