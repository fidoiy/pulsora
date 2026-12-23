import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import type { User } from '../../shared/types';
import { checkEmail, checkName, checkPassword, LIMITS, normalizeEmail } from '../../shared/validation';
import { Logo } from '../components/icons';
import { ThemeButton } from '../components/Layout';
import { Button, Field, FormError, PasswordField } from '../components/ui';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { passwordKey } from '../lib/password';
import { useSession } from '../lib/session';

export function Auth({ mode }: { mode: 'login' | 'register' }) {
  const { t, error: errorText } = useI18n();
  const { setUser, expired } = useSession();
  const [, navigate] = useLocation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const registering = mode === 'register';
  const text = (field: string) => (errors[field] ? errorText(errors[field]) : null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const address = normalizeEmail(email);
    const found: Record<string, string | null> = {
      name: registering ? checkName(name.trim()) : null,
      email: checkEmail(address),
      password: registering ? checkPassword(password) : password ? null : 'password_required',
    };
    const next = Object.fromEntries(Object.entries(found).filter((entry): entry is [string, string] => entry[1] !== null));
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) return void form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();

    setBusy(true);
    try {
      const key = await passwordKey(address, password);
      const { user } = await api<{ user: User }>(registering ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: registering ? { name: name.trim(), email: address, key } : { email: address, key },
      });
      navigate('/', { replace: true });
      setUser(user);
    } catch (reason) {
      setErrors({ [(reason instanceof ApiError && reason.field) || 'form']: errorCode(reason) });
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <header className="auth__top"><Logo /><ThemeButton /></header>
      <main className="auth__main">
        <section className="auth__pitch">
          <h1><span className="accent">{t('auth.heading')}</span> {t('auth.headingRest')}</h1>
          <p>{t('auth.lead')}</p>
        </section>
        <section className="card auth__card">
          <nav className="switch" aria-label={t('settings.account')}>
            <Link href="/login" replace aria-current={registering ? undefined : 'page'}>{t('auth.signIn')}</Link>
            <Link href="/register" replace aria-current={registering ? 'page' : undefined}>{t('auth.register')}</Link>
          </nav>
          <form onSubmit={submit} noValidate className="stack">
            {expired && !errors.form && <p className="note">{errorText('signed_out')}</p>}
            {registering && (
              <Field label={t('auth.name')} name="name" autoComplete="name" maxLength={LIMITS.name} value={name} error={text('name')}
                onChange={(event) => setName(event.target.value)} />
            )}
            <Field label={t('auth.email')} name="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none"
              maxLength={LIMITS.email} value={email} error={text('email')} onChange={(event) => setEmail(event.target.value)} />
            <PasswordField label={t('auth.password')} name="password" autoComplete={registering ? 'new-password' : 'current-password'}
              maxLength={LIMITS.passwordMax} value={password} error={text('password')}
              hint={registering ? t('auth.passwordHint') : undefined} onChange={(event) => setPassword(event.target.value)} />
            <FormError>{text('form')}</FormError>
            <Button type="submit" busy={busy} busyLabel={t(registering ? 'auth.registering' : 'auth.signingIn')}>
              {t(registering ? 'auth.register' : 'auth.signIn')}
            </Button>
          </form>
        </section>
      </main>
    </div>
  );
}
