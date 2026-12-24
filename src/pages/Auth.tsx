import { Credits } from '../components/Credits';
import { KeyRound, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { useEffect, useLayoutEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { readRecoveryCode } from '../../shared/recovery';
import type { User } from '../../shared/types';
import { checkEmail, checkLastName, checkName, checkPassword, isLatin, isShort, LIMITS, normalizeEmail } from '../../shared/validation';
import { Dunes } from '../components/Dunes';
import { LogoButton, Mark } from '../components/icons';
import { LanguagePicker } from '../components/LanguagePicker';
import { takePicked } from '../lib/language';
import { Button, Field, FormError, PasswordField } from '../components/ui';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { forgetKey, passwordKey } from '../lib/password';
import { useSession } from '../lib/session';

const ICON = { size: 20, 'aria-hidden': true } as const;

export function Auth({ mode }: { mode: 'login' | 'register' | 'recover' }) {
  // The keyboard of a phone scrolls this form; the page after it starts from its top.
  useLayoutEffect(() => () => window.scrollTo(0, 0), []);
  const { t, locale, error: errorText } = useI18n();
  const { setUser, setJoined, expired } = useSession();
  const [, navigate] = useLocation();
  const [name, setName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const registering = mode === 'register';
  const recovering = mode === 'recover';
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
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
      const { user } = await api<{ user: User }>(registering ? '/auth/register' : recovering ? '/auth/recover' : '/auth/login', {
        method: 'POST',
        body: registering ? { name: name.trim(), lastName: lastName.trim(), email: address, key, locale } : recovering ? { email: address, code: recoveryCode, newKey: key } : { email: address, key },
      });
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
            <p className="auth__lead">{recovering ? <>{t('recovery.lead')} <a href="https://t.me/asrorshef" target="_blank" rel="noopener">{t('privacy.contactLink')}</a></> : t('auth.lead')}</p>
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
                maxLength={LIMITS.email} value={email} error={text('email')} onChange={(event) => setEmail(event.target.value)} />
              {recovering && (
                <Field icon={<KeyRound {...ICON} />} label={t('recovery.code')} name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={60}
                  value={recoveryCode} error={text('code')} onChange={(event) => setRecoveryCode(event.target.value)} />
              )}
              <PasswordField icon={<LockKeyhole {...ICON} />} label={t(recovering ? 'settings.newPassword' : 'auth.password')} name="password" autoComplete={registering || recovering ? 'new-password' : 'current-password'}
                maxLength={LIMITS.passwordMax} value={password} error={(registering || recovering) && !isLatin(password) ? errorText('password_latin') : text('password')}
                hint={(registering || recovering) && isShort(password) ? t('auth.passwordHint') : undefined}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (errors.password) setErrors(({ password: _password, ...others }) => others);
                }} />
              <FormError>{text('form')}</FormError>
              <Button type="submit" busy={busy} busyLabel={t(registering ? 'auth.registering' : recovering ? 'common.saving' : 'auth.signingIn')}>
                {t(registering ? 'auth.register' : recovering ? 'recovery.submit' : 'auth.signIn')}
              </Button>
            </form>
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
