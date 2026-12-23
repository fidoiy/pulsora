import { Credits } from '../components/Credits';
import { KeyRound, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { useLayoutEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { readRecoveryCode } from '../../shared/recovery';
import type { User } from '../../shared/types';
import { checkEmail, checkLastName, checkName, checkPassword, isLatin, isShort, LIMITS, normalizeEmail } from '../../shared/validation';
import { Dunes } from '../components/Dunes';
import { Logo, Mark } from '../components/icons';
import { LanguagePicker } from '../components/LanguagePicker';
import { takePicked } from '../lib/language';
import { Button, Field, FormError, PasswordField } from '../components/ui';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { passwordKey } from '../lib/password';
import { useSession } from '../lib/session';

const ICON = { size: 18, strokeWidth: 1.75, 'aria-hidden': true } as const;

export function Auth({ mode }: { mode: 'login' | 'register' | 'recover' }) {
  // The keyboard of a phone scrolls this form; the page after it starts from its top.
  useLayoutEffect(() => () => window.scrollTo(0, 0), []);
  const { t, locale, error: errorText } = useI18n();
  const { setUser, setCode, expired } = useSession();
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
      const { user, code } = await api<{ user: User; code?: string }>(registering ? '/auth/register' : recovering ? '/auth/recover' : '/auth/login', {
        method: 'POST',
        body: registering ? { name: name.trim(), lastName: lastName.trim(), email: address, key, locale } : recovering ? { email: address, code: recoveryCode, newKey: key } : { email: address, key },
      });
      // A language picked here goes on into the account; should that fail, the account keeps its own.
      const picked = takePicked();
      const other = !registering && picked && picked !== user.locale ? await api('/me', { method: 'PATCH', body: { locale: picked } }).then(() => picked, () => null) : null;
      navigate('/', { replace: true });
      setUser(other ? { ...user, locale: other } : user);
      if (code) setCode(code);
    } catch (reason) {
      setErrors({ [(reason instanceof ApiError && reason.field) || 'form']: errorCode(reason) });
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <header className="auth__top"><Logo /><LanguagePicker /></header>
      <main className="auth__main">
        <div className="auth__window" data-view={registering ? 'dawn' : 'day'}>
          <div className="auth__view">
            {/* Both wait here, so going from one form to the other only fades between them. */}
            <Dunes view="day" on={!registering} />
            <Dunes view="dawn" on={registering} />
            <p key={mode}>{registering ? t('auth.start') : `${t('auth.heading')} ${t('auth.headingRest')}`}</p>
          </div>
          <section key={mode} className="auth__form">
            <span className="auth__sign" aria-hidden="true"><Mark /></span>
            <h1>{t(registering ? 'auth.register' : recovering ? 'recovery.title' : 'auth.welcome')}</h1>
            <p className="auth__lead">{t(recovering ? 'recovery.lead' : 'auth.lead')}</p>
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
