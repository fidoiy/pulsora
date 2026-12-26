import { Credits } from '../components/Credits';
import { KeyRound, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { useEffect, useLayoutEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { readRecoveryCode } from '../../shared/recovery';
import type { User } from '../../shared/types';
import { checkEmail, checkLastName, checkName, checkPassword, isLatin, isShort, LIMITS, normalizeEmail } from '../../shared/validation';
import { Dunes } from '../components/Dunes';
import { GoogleMark, LogoButton, Mark } from '../components/icons';
import { LanguagePicker } from '../components/LanguagePicker';
import { takePicked } from '../lib/language';
import { Button, Field, FormError, PasswordField } from '../components/ui';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { isInsideApp } from '../lib/install';
import { forgetKey, passwordKey } from '../lib/password';
import { useSession } from '../lib/session';

const ICON = { size: 20, 'aria-hidden': true } as const;

/** Why the server sent somebody back from Google (worker/google.ts) */
const REFUSED = ['google_failed', 'google_password', 'too_many_attempts'];
function refusedByGoogle(): Record<string, string> {
  const code = new URLSearchParams(window.location.search).get('google');
  return code && REFUSED.includes(code) ? { form: code } : {};
}

export function Auth({ mode }: { mode: 'login' | 'register' | 'recover' }) {
  // The keyboard of a phone scrolls this form; the page after it starts from its top.
  useLayoutEffect(() => () => window.scrollTo(0, 0), []);
  const { t, locale, error: errorText } = useI18n();
  const { setUser, setJoined, expired, google } = useSession();
  const [, navigate] = useLocation();
  const [name, setName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  /** The code for a new password is on its way, so the form asks for it */
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>(refusedByGoogle);
  // Told once: opening the page again starts afresh.
  useEffect(() => { if (window.location.search) window.history.replaceState(window.history.state, '', window.location.pathname); }, []);
  const [busy, setBusy] = useState(false);
  const registering = mode === 'register';
  const recovering = mode === 'recover';
  const asking = recovering && !sent;
  const view = registering ? 'dawn' : recovering ? 'night' : 'day';
  // Making the key takes a phone a moment, so signing in starts it as soon as the typing stops.
  useEffect(() => {
    const address = normalizeEmail(email);
    if (mode !== 'login' || !password || checkEmail(address)) return;
    const timer = setTimeout(() => { passwordKey(address, password).catch(() => {}); }, 300);
    return () => clearTimeout(timer);
  }, [mode, email, password]);
  useEffect(() => forgetKey, []);
  const text = (field: string) => (errors[field] ? errorText(errors[field]) : null);

  useEffect(() => setSent(false), [mode]);

  async function sendCode() {
    if (busy) return;
    const wrong = checkEmail(normalizeEmail(email));
    setErrors(wrong ? { email: wrong } : {});
    if (wrong) return void document.querySelector<HTMLInputElement>('[name="email"]')?.focus();
    setBusy(true);
    try {
      await api('/auth/recover/send', { method: 'POST', body: { email: normalizeEmail(email) } });
      setRecoveryCode('');
      setSent(true);
    } catch (reason) {
      setErrors({ [(reason instanceof ApiError && reason.field) || 'form']: errorCode(reason) });
    }
    setBusy(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (asking) return void sendCode();
    const form = event.currentTarget;
    const address = normalizeEmail(email);
    const found: Record<string, string | null> = {
      name: registering ? checkName(name.trim()) : null,
      lastName: registering ? checkLastName(lastName.trim()) : null,
      email: checkEmail(address),
      code: recovering && !readRecoveryCode(recoveryCode) ? 'wrong_code_shape' : null,
      password: registering || recovering ? checkPassword(password) : password ? null : 'password_required',
    };
    const next = Object.fromEntries(Object.entries(found).filter((entry): entry is [string, string] => entry[1] !== null));
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) return void form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();

    setBusy(true);
    try {
      const key = await passwordKey(address, password);
      const signIn = () => api<{ user: User }>('/auth/login', { method: 'POST', body: { email: address, key } });
      const { user } = registering
        ? await api<{ user: User }>('/auth/register', { method: 'POST', body: { name: name.trim(), lastName: lastName.trim(), email: address, key, locale } }).catch((reason) => {
          // Whoever left the window of the code already has an account: the same password leads back to it.
          if (errorCode(reason) !== 'email_taken') throw reason;
          return signIn().catch(() => { throw reason; });
        })
        : recovering ? await api<{ user: User }>('/auth/recover', { method: 'POST', body: { email: address, code: recoveryCode, newKey: key } }) : await signIn();
      // A language picked here goes on into the account; should that fail, the account keeps its own.
      const picked = takePicked();
      const other = !registering && picked && picked !== user.locale ? await api('/me', { method: 'PATCH', body: { locale: picked } }).then(() => picked, () => null) : null;
      setJoined(registering);
      setUser(other ? { ...user, locale: other } : user);
      // A new account waits here for the code (App.tsx). The form stays filled in, so a wrong email can be corrected.
      if (user.locked) setBusy(false);
      else navigate('/', { replace: true });
    } catch (reason) {
      setErrors({ [(reason instanceof ApiError && reason.field) || 'form']: errorCode(reason) });
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <header className="auth__top"><LogoButton label={t('app.name')} /><LanguagePicker /></header>
      <main className="auth__main">
        <div className="auth__window" data-view={view}>
          <div className="auth__view">
            {/* All wait here, so going from one form to the other only fades between them. */}
            <Dunes view="day" on={view === 'day'} />
            <Dunes view="dawn" on={view === 'dawn'} />
            <Dunes view="night" on={view === 'night'} />
            <p key={mode}>{registering ? t('auth.start') : recovering ? t('auth.happens') : `${t('auth.heading')} ${t('auth.headingRest')}`}</p>
          </div>
          <section key={mode} className="auth__form">
            <span className="auth__sign" aria-hidden="true"><Mark /></span>
            <h1>{t(registering ? 'auth.register' : recovering ? 'recovery.title' : 'auth.welcome')}</h1>
            <p className="auth__lead" role={recovering ? 'status' : undefined}>{t(asking ? 'recovery.lead' : recovering ? 'recovery.sent' : 'auth.lead')}</p>
            <form onSubmit={submit} noValidate className="stack">
              {expired && !errors.form && <p className="note">{errorText('signed_out')}</p>}
              {registering && (
                <div className="auth__names">
                  <Field icon={<UserRound {...ICON} />} label={t('settings.firstName')} name="name" autoComplete="given-name" maxLength={LIMITS.name} value={name} error={text('name')}
                    onChange={(event) => setName(event.target.value)} />
                  <Field icon={<UserRound {...ICON} />} label={t('settings.lastName')} name="lastName" autoComplete="family-name" maxLength={LIMITS.name} value={lastName} error={text('lastName')}
                    onChange={(event) => setLastName(event.target.value)} />
                </div>
              )}
              <Field icon={<Mail {...ICON} />} label={t('auth.email')} name="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none"
                maxLength={LIMITS.email} value={email} error={text('email')} onChange={(event) => {
                  setEmail(event.target.value);
                  // The code went to the other address
                  setSent(false);
                }} />
              {recovering && sent && (
                <Field icon={<KeyRound {...ICON} />} label={t('recovery.code')} name="code" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} autoFocus maxLength={60}
                  value={recoveryCode} error={text('code')} onChange={(event) => setRecoveryCode(event.target.value)} />
              )}
              {!asking && <PasswordField icon={<LockKeyhole {...ICON} />} label={t(recovering ? 'settings.newPassword' : 'auth.password')} name="password" autoComplete={registering || recovering ? 'new-password' : 'current-password'}
                maxLength={LIMITS.passwordMax} value={password} error={(registering || recovering) && !isLatin(password) ? errorText('password_latin') : text('password')}
                hint={(registering || recovering) && isShort(password) ? t('auth.passwordHint') : undefined}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (errors.password) setErrors(({ password: _password, ...others }) => others);
                }} />}
              <FormError>{text('form')}</FormError>
              <Button type="submit" busy={busy} busyLabel={asking ? `${t('common.loading')}…` : t(registering ? 'auth.registering' : recovering ? 'common.saving' : 'auth.signingIn')}>
                {t(registering ? 'auth.register' : asking ? 'recovery.send' : recovering ? 'recovery.submit' : 'auth.signIn')}
              </Button>
            </form>
            {google && !recovering && (
              <>
                <p className="auth__or">{t('auth.or')}</p>
                <a className="btn btn--google" href={`/api/auth/google?locale=${locale}`} onClick={(event) => {
                  if (!isInsideApp) return;
                  event.preventDefault();
                  setErrors({ form: 'google_inside' });
                }}><GoogleMark /><span>{t('auth.google')}</span></a>
              </>
            )}
            {recovering && sent && <p className="auth__other"><button type="button" aria-disabled={busy} onClick={() => void sendCode()}>{t('recovery.again')}</button></p>}
            <p className="auth__other">
              {!recovering && <>{t(registering ? 'auth.haveAccount' : 'auth.newHere')} </>}
              <Link href={mode === 'login' ? '/register' : '/login'} replace onClick={() => setErrors({})}>{t(mode === 'login' ? 'auth.register' : recovering ? 'recovery.back' : 'auth.signIn')}</Link>
            </p>
            {mode === 'login' && <p className="auth__other auth__forgot"><Link href="/recover" replace onClick={() => setErrors({})}>{t('recovery.forgot')}</Link></p>}
          </section>
        </div>
      </main>
      <Credits privacy />
    </div>
  );
}
