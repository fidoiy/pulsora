import { ArrowRight } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { CURRENCIES } from '../../shared/money';
import type { User } from '../../shared/types';
import { checkName, checkPassword, LIMITS } from '../../shared/validation';
import { Button, Field, FormError, PasswordField, Segmented, Select, Sheet } from '../components/ui';
import { LANGUAGES, useI18n } from '../i18n';
import { api, errorCode } from '../lib/api';
import { useData } from '../lib/data';
import { passwordKey } from '../lib/password';
import { useSession } from '../lib/session';
import { setTheme, useTheme, type Theme } from '../lib/theme';

function Profile() {
  const { t, error: errorText, locale } = useI18n();
  const { user, setUser } = useSession();
  const { notify, changed } = useData();
  const [name, setName] = useState(user!.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function update(body: Partial<User>) {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ user: User }>('/me', { method: 'PATCH', body });
      setUser(data.user);
      changed();
      notify(t('common.saved'));
    } catch (reason) {
      setError(errorCode(reason));
    } finally {
      setBusy(false);
    }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    const problem = checkName(name.trim());
    if (problem) return setError(problem);
    void update({ name: name.trim() });
  }

  return (
    <section className="card settings__card">
      <h2>{t('settings.profile')}</h2>
      <p>{t('settings.signedInAs', { email: user!.email })}</p>
      <form onSubmit={save} className="stack" noValidate>
        <Field label={t('auth.name')} name="name" autoComplete="name" maxLength={LIMITS.name} value={name} error={error ? errorText(error) : null}
          onChange={(event) => setName(event.target.value)} />
        <Button type="submit" variant="line" busy={busy} busyLabel={t('common.saving')} disabled={busy || name.trim() === user!.name}>{t('common.save')}</Button>
      </form>
      {Object.keys(LANGUAGES).length > 1 && (
        <Select label={t('settings.language')} value={locale} onChange={(value) => void update({ locale: value })}>
          {Object.entries(LANGUAGES).map(([code, { label }]) => <option key={code} value={code}>{label}</option>)}
        </Select>
      )}
      {Object.keys(CURRENCIES).length > 1 && (
        <Select label={t('settings.currency')} value={user!.currency} onChange={(value) => void update({ currency: value })}>
          {Object.keys(CURRENCIES).map((code) => <option key={code}>{code}</option>)}
        </Select>
      )}
    </section>
  );
}

function Password() {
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
      setCurrent('');
      setNext('');
      notify(t('settings.passwordChanged'));
    } catch (reason) {
      const code = errorCode(reason);
      setError({ code, field: code === 'wrong_password' ? 'current' : 'form' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card settings__card">
      <h2>{t('settings.password')}</h2>
      <form onSubmit={save} className="stack" noValidate>
        <input type="text" name="username" autoComplete="username" value={user!.email} readOnly hidden />
        <PasswordField label={t('settings.currentPassword')} name="current" autoComplete="current-password" maxLength={LIMITS.passwordMax}
          value={current} error={text('current')} onChange={(event) => setCurrent(event.target.value)} />
        <PasswordField label={t('settings.newPassword')} name="next" autoComplete="new-password" maxLength={LIMITS.passwordMax}
          value={next} error={text('next')} hint={t('auth.passwordHint')} onChange={(event) => setNext(event.target.value)} />
        <FormError>{text('form')}</FormError>
        <Button type="submit" variant="line" busy={busy} busyLabel={t('common.saving')}>{t('settings.changePassword')}</Button>
      </form>
    </section>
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
    <Sheet title={t('settings.deleteAccount')} onClose={onClose}>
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

export function Settings() {
  const { t, error: errorText } = useI18n();
  const { setUser } = useSession();
  const { choice } = useTheme();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      await api('/auth/logout', { method: 'POST' });
      setUser(null);
    } catch (reason) {
      setError(errorCode(reason));
      setBusy(false);
    }
  }

  return (
    <>
      <header className="page-head"><h1>{t('settings.title')}</h1></header>
      <div className="settings">
        <Profile />
        <Password />
        <section className="card settings__card">
          <h2>{t('settings.appearance')}</h2>
          <Segmented<Theme> label={t('settings.theme')} value={choice} onChange={setTheme}
            options={[{ value: 'system', label: t('settings.system') }, { value: 'light', label: t('settings.light') }, { value: 'dark', label: t('settings.dark') }]} />
          <Link href="/categories" className="settings__link">
            <span><strong>{t('nav.categories')}</strong><span>{t('settings.categoriesText')}</span></span>
            <ArrowRight size={18} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </section>
        <section className="card settings__card">
          <h2>{t('settings.account')}</h2>
          <FormError>{error ? errorText(error) : null}</FormError>
          <div className="btns">
            <Button variant="line" busy={busy} onClick={signOut}>{t('settings.signOut')}</Button>
            <Button variant="quiet" onClick={() => setDeleting(true)}>{t('settings.deleteAccount')}</Button>
          </div>
        </section>
      </div>
      {deleting && <DeleteAccount onClose={() => setDeleting(false)} />}
    </>
  );
}
