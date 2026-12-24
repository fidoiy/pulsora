import { BadgeCheck, RotateCw } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { User } from '../../shared/types';
import { fullName } from '../../shared/validation';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useData } from '../lib/data';
import { useSession } from '../lib/session';
import { Button, FormError, Sheet } from './ui';

/** The name of a person, with a badge after it once their email is confirmed. */
export function FullName({ person }: { person: Pick<User, 'name' | 'lastName' | 'verified'> }) {
  const { t } = useI18n();
  return (
    <span className="named">
      <span>{fullName(person)}</span>
      {person.verified === 1 && <BadgeCheck className="verified" size={20} role="img" aria-label={t('verify.done')} data-color="sky" />}
    </span>
  );
}

const LENGTH = 6;

/** One field under six boxes, so that typing, pasting and the code offered by a phone all work as in any field. */
function CodeField({ value, error, onChange }: { value: string; error: string | null; onChange: (value: string) => void }) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className="code" data-invalid={error ? '' : undefined}>
      <div className="code__boxes">
        <input name="code" aria-label={t('verify.code')} inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={12} value={value}
          aria-invalid={error ? true : undefined} aria-describedby={error ? id : undefined}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, LENGTH))}
          // The boxes show the caret after the last number, so it is kept there
          onSelect={({ currentTarget: field }) => { if (field.selectionStart === field.selectionEnd) field.setSelectionRange(field.value.length, field.value.length); }} />
        {Array.from({ length: LENGTH }, (_, index) => (
          <span key={index} aria-hidden="true" data-active={index === Math.min(value.length, LENGTH - 1) ? '' : undefined}>{value[index]}</span>
        ))}
      </div>
      {error && <p id={id} className="field__error">{error}</p>}
    </div>
  );
}

/** Confirms the email: a code goes to it and is typed here. */
export function VerifyEmail({ onClose }: { onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user, setUser } = useSession();
  const { notify } = useData();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (reason) {
      // The next try starts with empty boxes
      if (errorCode(reason) === 'wrong_verify_code') setCode('');
      setError({ code: errorCode(reason), field: reason instanceof ApiError ? reason.field : undefined });
    }
    setBusy(false);
  }
  const send = () => run(async () => {
    await api('/me/verify/send', { method: 'POST' });
    setCode('');
    setSent(true);
  });
  const confirm = (typed: string) => run(async () => {
    const data = await api<{ user: User }>('/me/verify', { method: 'POST', body: { code: typed } });
    setUser(data.user);
    notify(t('verify.done'));
    onClose();
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!sent) return void send();
    if (code.length < LENGTH) return setError({ code: 'verify_code_shape', field: 'code' });
    void confirm(code);
  }

  return (
    <Sheet title={t('verify.title')} onClose={onClose} dock>
      <form className="editor" data-color="sky" onSubmit={submit} noValidate>
        <div className="editor__body verify">
          <p>{t(sent ? 'verify.sent' : 'verify.lead')} <strong>{user!.email}</strong>{sent && t('verify.spam')}</p>
          {sent && (
            <>
              <CodeField value={code} error={error?.field === 'code' ? errorText(error.code) : null} onChange={(typed) => {
                setCode(typed);
                setError(null);
                // The last number finishes it, also when the phone fills in the whole code.
                if (typed.length === LENGTH && typed !== code) void confirm(typed);
              }} />
              <button type="button" className="link" disabled={busy} onClick={() => void send()}><RotateCw size={16} />{t('verify.again')}</button>
            </>
          )}
          <FormError>{error && error.field !== 'code' ? errorText(error.code) : null}</FormError>
        </div>
        <footer className="editor__foot">
          <Button type="submit" className="grow" busy={busy} busyLabel={`${t('common.loading')}…`}>{t(sent ? 'verify.confirm' : 'verify.send')}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
