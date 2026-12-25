import { BadgeCheck, ChevronLeft, Mail, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { User } from '../../shared/types';
import { fullName } from '../../shared/validation';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useSession } from '../lib/session';
import { NoteCard } from './NoteCard';
import { Button, FormError, Sheet } from './ui';

/** The name of a person, with a badge after it once their email is confirmed. */
export function FullName({ person }: { person: Pick<User, 'name' | 'lastName' | 'verified'> }) {
  const { t } = useI18n();
  return (
    <span className="named">
      <span>{fullName(person)}</span>
      {person.verified === 1 && <BadgeCheck className="verified" size={16} role="img" aria-label={t('verify.done')} data-color="sky" />}
    </span>
  );
}

const LENGTH = 6;
/** Seconds before another letter can be asked for */
const WAIT = 30;
/** How long the boxes shake after a wrong code, and how long they hop one after another after the right one (app.css). */
const SHAKE = 420, HOPS = 760;
const played = (time: number) => new Promise((done) => setTimeout(done, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : time));

/** One field under six boxes, so that typing, pasting and the code offered by a phone all work as in any field. */
function CodeField({ value, error, right, onChange }: { value: string; error: string | null; right: boolean; onChange: (value: string) => void }) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className="code" data-invalid={error ? '' : undefined} data-right={right ? '' : undefined}>
      <div className="code__boxes">
        <input name="code" aria-label={t('verify.code')} inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={12} value={value}
          aria-invalid={error ? true : undefined} aria-describedby={id}
          onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, LENGTH))}
          // The boxes show the caret after the last number, so it is kept there
          onSelect={({ currentTarget: field }) => { if (field.selectionStart === field.selectionEnd) field.setSelectionRange(field.value.length, field.value.length); }} />
        {Array.from({ length: LENGTH }, (_, index) => (
          <span key={index} aria-hidden="true" data-active={index === value.length ? '' : undefined} style={{ '--i': index } as object}>{value[index] && <b>{value[index]}</b>}</span>
        ))}
      </div>
      {/* An error takes the place of the hint, so the window keeps its size */}
      <p key={error} id={id} className={error ? 'field__error' : undefined}>{error ?? t('verify.spam')}</p>
    </div>
  );
}

/** Asks the owner of an account made before codes to confirm it, each time the app opens. */
export function VerifyCard(props: { onOpen: () => void; onClose: () => void }) {
  const { t } = useI18n();
  return <NoteCard icon={<TriangleAlert size={20} aria-hidden="true" />} text={t('verify.title')} {...props} />;
}

/** A new account opens only with the code. Whoever typed a wrong email signs out and corrects it. */
export function VerifyGate() {
  const { setUser, setJoined } = useSession();
  async function leave() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setJoined(false);
    setUser(null);
  }
  return <VerifyEmail gate onClose={() => void leave()} />;
}

/** Confirms the email: a code goes to it and is typed here. */
export function VerifyEmail({ gate, onDone, onClose }: { gate?: boolean; onDone?: () => void; onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user, setUser, joined, setJoined } = useSession();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  const [right, setRight] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function run(work: () => Promise<void>, shakes = false) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (reason) {
      setError({ code: errorCode(reason), field: reason instanceof ApiError ? reason.field : undefined });
      // The next try starts with empty boxes, once they have shaken
      if (shakes) await played(SHAKE);
      setCode('');
    }
    setBusy(false);
  }
  const send = () => run(async () => {
    await api('/me/verify/send', { method: 'POST' });
    setCode('');
    setSent(true);
    setWait(WAIT);
  });
  const confirm = (typed: string) => run(async () => {
    const data = await api<{ user: User }>('/me/verify', { method: 'POST', body: { code: typed } });
    setRight(true);
    await played(HOPS);
    setUser(data.user);
    if (gate) return;
    onDone?.();
    onClose();
  }, true);
  // Right after registering the code is on its way at once.
  useEffect(() => {
    if (!gate || !joined) return;
    setJoined(false);
    void send();
  }, []);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!sent) return void send();
    if (code.length < LENGTH) return setError({ code: 'verify_code_shape', field: 'code' });
    void confirm(code);
  }

  // The time stands out, wherever the language puts it
  const [before, after] = t('verify.wait', { time: '|' }).split('|');
  return (
    <Sheet title={t(sent ? 'verify.enter' : 'verify.title')} onClose={onClose} dock fixed={gate}
      note={<>{t(sent ? 'verify.sent' : 'verify.lead')} <strong>{user!.email}</strong></>}
      action={<button type="button" className="round-btn verify__out" aria-label={t(gate ? 'verify.other' : 'verify.later')} onClick={onClose}><ChevronLeft size={20} aria-hidden="true" /></button>}
      icon={<span key={String(right)} className="verify__icon" data-color="sky" aria-hidden="true">{right ? <BadgeCheck className="verified" size={24} /> : <Mail size={24} />}</span>}>
      <form className="editor" data-color="sky" onSubmit={submit} noValidate>
        <div className="editor__body verify">
          {sent && (
            <CodeField value={code} right={right} error={error?.field === 'code' ? errorText(error.code) : null} onChange={(typed) => {
              if (busy) return;
              setCode(typed);
              setError(null);
              // The last number finishes it, also when the phone fills in the whole code.
              if (typed.length === LENGTH && typed !== code) void confirm(typed);
            }} />
          )}
          <FormError>{error && error.field !== 'code' ? errorText(error.code) : null}</FormError>
        </div>
        <footer className="editor__foot">
          {/* The last number sends the code by itself; the button is for those who look for one */}
          <Button ref={first} type="submit" busy={busy} busyLabel={sent ? undefined : `${t('common.loading')}…`} aria-disabled={sent && code.length < LENGTH}>{t(sent ? 'verify.confirm' : 'verify.send')}</Button>
          {sent && (wait > 0 ? <p className="verify__again"><span>{before}<strong>{`0:${String(wait).padStart(2, '0')}`}</strong>{after}</span></p>
            : <button type="button" className="verify__again" aria-disabled={busy} onClick={() => void send()}>{t('verify.again')}</button>)}
        </footer>
      </form>
    </Sheet>
  );
}
