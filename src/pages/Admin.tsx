import { Activity, Ban, Banknote, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, CircleDollarSign, Clock, Coins, Database, KeyRound, MonitorSmartphone, ReceiptText, RefreshCw, TriangleAlert, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { daysBetween, toDateString } from '../../shared/dates';
import type { AdminReport } from '../../shared/types';
import { checkEmail, fullName, LIMITS, normalizeEmail, PEOPLE_PAGE } from '../../shared/validation';
import { Avatar } from '../components/Avatar';
import { RecoveryCode } from '../components/RecoveryCode';
import { Button, Field, LoadError, PasswordField, Sheet, Skeleton, TrashButton } from '../components/ui';
import { useI18n } from '../i18n';
import { compactNumber, dateFormat, DIGITS } from '../i18n/intl';
import { api, ApiError, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { createFormat, today, useFormat } from '../lib/format';
import { passwordKey } from '../lib/password';
import { useSession } from '../lib/session';

/** The bank sets no rates on days off; older than this means they stopped arriving. */
const OLD_RATES = 10;
/** 21:47: shorter than 09:47 PM, so it fits beside a balance. */
const CLOCK = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;

const ratesAreOld = (date: string | null) => !date || daysBetween(date, today()) > OLD_RATES;

/** Whether the email of a person is confirmed, in words. */
function Status({ person }: { person: Pick<AdminReport['list'][number], 'verified'> }) {
  const { t } = useI18n();
  return <span className="status" data-verified={person.verified ? '' : undefined}>{t(person.verified ? 'admin.verified' : 'admin.unverified')}</span>;
}

/** One number about the whole service. */
function Fact({ icon, color, label, value, children }: { icon: ReactNode; color: string; label: string; value: string; children: ReactNode }) {
  return <li className="card" data-color={color}><h2>{icon}{label}</h2><strong>{value}</strong><span>{children}</span></li>;
}

/** One part of the system: what it is, its state and a word about it. */
function Part({ icon, color, label, value, note }: { icon: ReactNode; color: string; label: string; value: string; note: string }) {
  return <div data-color={color}><dt>{icon}{label}</dt><dd>{value}</dd><dd>{note}</dd></div>;
}

type Person = AdminReport['list'][number];

/** Balances are in dollars, except when there are no exchange rates. */
const DollarSign = ({ currency }: { currency: string }) => currency === 'USD' && <CircleDollarSign size={16} aria-hidden="true" />;

/** What is known about one person. Deleting asks for the admin's own password, so an unlocked computer is not enough to erase somebody. */
function PersonSheet({ person, balance, moment, onClose, onDone }: { person: Person; balance: ReactNode; moment: (at: number) => string; onClose: () => void; onDone: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const { notify } = useData();
  const [asking, setAsking] = useState(false);
  const [resetting, setResetting] = useState(false);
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
      await api(`/admin/people/${person.id}`, { method: 'DELETE', body: { key: await passwordKey(user!.email, password) } });
      onClose();
      notify(t('admin.removed'));
      onDone();
    } catch (reason) {
      setError(errorCode(reason));
      setBusy(false);
    }
  }
  if (resetting) return <ResetSheet person={person} onClose={onClose} />;
  if (!asking) {
    return (
      <Sheet key="person" title={t('admin.user')} onClose={onClose}
        action={person.id !== user?.id && <TrashButton label={t('settings.deleteAccount')} onClick={() => setAsking(true)} />}>
        <div className="details person">
          <Avatar user={person} />
          <dl>
            <div><dt>{t('admin.name')}</dt><dd>{fullName(person)}</dd></div>
            <div><dt>{t('admin.status')}</dt><dd><Status person={person} /></dd></div>
            <div><dt>{t('admin.balance')}</dt><dd className="members__sum" data-minus={person.balance < 0 || undefined}><DollarSign currency={person.currency} />{balance}</dd></div>
            <div><dt>{t('admin.seen')}</dt><dd>{moment(person.seenAt || person.joinedAt)}</dd></div>
            <div><dt>{t('admin.joined')}</dt><dd>{moment(person.joinedAt)}</dd></div>
          </dl>
          {person.id !== user?.id && <Button variant="line" onClick={() => setResetting(true)}><KeyRound size={20} aria-hidden="true" />{t('recovery.make')}</Button>}
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet key="delete" title={t('admin.removeTitle')} onClose={onClose} dock>
      <form className="editor" onSubmit={remove} noValidate>
        <div className="editor__body">
          <div className="members__chosen"><Avatar user={person} /><p><strong>{fullName(person)}</strong><span>{t('admin.removeText')}</span></p></div>
          <PasswordField label={t('admin.yourPassword')} name="confirm" autoComplete="current-password" autoFocus value={password}
            maxLength={LIMITS.passwordMax} error={error ? errorText(error) : null} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <footer className="editor__foot">
          <Button type="submit" variant="danger" className="grow" busy={busy} busyLabel={t('common.deleting')}>{t('common.delete')}</Button>
          <Button variant="line" onClick={onClose}>{t('common.cancel')}</Button>
        </footer>
      </form>
    </Sheet>
  );
}

/** A code for a person who forgot their password. They tell their email themselves and the server compares it, so the code cannot go to somebody with the same name. */
function ResetSheet({ person, onClose }: { person: Person; onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  async function make(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const address = normalizeEmail(email);
    const wrong = checkEmail(address);
    if (wrong) return setError({ code: wrong, field: 'email' });
    if (!password) return setError({ code: 'password_required' });
    setBusy(true);
    setError(null);
    try {
      const { code } = await api<{ code: string }>(`/admin/people/${person.id}/recovery`, { method: 'POST', body: { email: address, key: await passwordKey(user!.email, password) } });
      setMade(code);
    } catch (reason) {
      setError({ code: errorCode(reason), field: reason instanceof ApiError ? reason.field : undefined });
      setBusy(false);
    }
  }
  if (made) return <RecoveryCode name={fullName(person)} code={made} onClose={onClose} />;
  return (
    <Sheet key="reset" title={t('recovery.make')} onClose={onClose} dock>
      <form className="editor" onSubmit={make} noValidate>
        <div className="editor__body recovery">
          <p><strong>{fullName(person)}</strong><br />{t('recovery.makeText')}</p>
          <Field label={t('recovery.email')} name="person" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoFocus value={email}
            maxLength={LIMITS.email} error={error?.field === 'email' ? errorText(error.code) : null} onChange={(event) => setEmail(event.target.value)} />
          <PasswordField label={t('admin.yourPassword')} name="confirm" autoComplete="current-password" value={password}
            maxLength={LIMITS.passwordMax} error={error && error.field !== 'email' ? errorText(error.code) : null} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <footer className="editor__foot">
          <Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('recovery.get')}</Button>
        </footer>
      </form>
    </Sheet>
  );
}

/** Up to five page numbers around the open one, and arrows. The mark slides to the open page. */
function Pages({ page, count, onPage }: { page: number; count: number; onPage: (page: number) => void }) {
  const { t } = useI18n();
  const shown = Math.min(count, 5);
  const start = Math.max(1, Math.min(page - 2, count - shown + 1));
  return (
    <nav className="pages" aria-label={t('admin.pages')}>
      <button type="button" className="round-btn" aria-label={t('admin.back')} disabled={page === 1} onClick={() => onPage(page - 1)}><ChevronLeft size={20} aria-hidden="true" /></button>
      <div className="pages__numbers">
        <span className="pages__mark" style={{ '--at': page - start } as object} />
        {Array.from({ length: shown }, (_, i) => start + i).map((n) => (
          <button key={n} type="button" aria-label={t('admin.page', { number: n })} aria-current={n === page ? 'page' : undefined} onClick={() => n !== page && onPage(n)}>{n}</button>
        ))}
      </div>
      <button type="button" className="round-btn" aria-label={t('admin.next')} disabled={page === count} onClick={() => onPage(page + 1)}><ChevronRight size={20} aria-hidden="true" /></button>
    </nav>
  );
}

export default function Admin() {
  const { t, plural, locale } = useI18n();
  const [page, setPage] = useState(1);
  const [turned, setTurned] = useState(false);
  const [turns, setTurns] = useState(0);
  const report = useResource<AdminReport>(`/admin?offset=${-new Date().getTimezoneOffset()}&page=${page}`, 0);
  const { data } = report;
  // The last person of the last page was deleted, or somebody left.
  if (data && page > 1 && !data.list.length && data.first === (page - 1) * PEOPLE_PAGE) setPage(page - 1);
  const [readAt, setReadAt] = useState<string | null>(null);
  useEffect(() => {
    if (data) setReadAt(dateFormat(locale, { ...CLOCK }).format(new Date()));
  }, [data, locale]);
  const problem = !data ? null : data.errors.day ? plural('admin.failed', data.errors.day) : ratesAreOld(data.ratesDate) ? t('admin.ratesOld') : null;
  return (
    <>
      <header className="page-head page-head--icon admin__head">
        <h1>{t('admin.title')}</h1>
        <p className="admin__state" role="status" data-color={problem ? 'coral' : 'green'}>
          {data && readAt && <>
            {problem ? <TriangleAlert size={20} aria-hidden="true" /> : <CircleCheck size={20} aria-hidden="true" />}
            <span><strong>{problem ?? t('admin.fine')}</strong> <span>{t('admin.updated', { time: readAt })}</span></span>
          </>}
        </p>
        <button type="button" className="round-btn" aria-label={t('admin.refresh')} disabled={report.loading} onClick={() => { setTurns(turns + 1); report.reload(); }}>
          <RefreshCw size={20} aria-hidden="true" style={{ transform: `rotate(${turns}turn)` }} />
        </button>
      </header>
      {report.error && <LoadError code={report.error} onRetry={report.reload} />}
      {report.data ? <Report data={report.data} page={page} turned={turned} stale={report.loading && report.data.first === (page - 1) * PEOPLE_PAGE} onChange={report.reload} onPage={(next) => { setTurned(true); setPage(next); }} /> : !report.error && <Skeleton rows={6} />}
    </>
  );
}

function Report({ data, page, turned, stale, onChange, onPage }: {
  data: AdminReport; page: number; /** People come in one by one only after a page was turned */ turned: boolean; stale: boolean; onChange: () => void; onPage: (page: number) => void;
}) {
  const card = useRef<HTMLElement>(null);
  // Another page is read from its top.
  const turn = (next: number) => {
    if (card.current!.getBoundingClientRect().top < 0) card.current!.scrollIntoView();
    onPage(next);
  };
  const [chosen, setChosen] = useState<Person | null>(null);
  const { t, plural, locale } = useI18n();
  const format = useFormat();
  const number = useMemo(() => new Intl.NumberFormat(DIGITS), []);
  /** 1,234 or 1.2M: three numbers share one row on a phone. */
  const short = useMemo(() => compactNumber(locale), [locale]);
  const brief = (value: number) => (value < 1e4 ? number.format(value) : short(value));
  const time = useMemo(() => dateFormat(locale, { day: 'numeric', month: 'short', ...CLOCK }), [locale]);
  const withYear = useMemo(() => dateFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }), [locale]);
  /** "Today", "Yesterday", "Dec 3" or "Nov 18, 2025" */
  const day = (at: number) => {
    const date = toDateString(new Date(at));
    if (daysBetween(date, today()) < 2) return format.day(date);
    return date.slice(0, 4) === today().slice(0, 4) ? format.shortDay(date) : withYear.format(at);
  };
  const clock = useMemo(() => dateFormat(locale, { ...CLOCK }), [locale]);
  /** "Today, 21:47" */
  const moment = (at: number) => `${day(at)}, ${clock.format(at)}`;
  /** The icon of a dollar already names it, so only other currencies are written out. */
  const balance = (amount: number, currency: string) => {
    const { number: sum, money } = createFormat(locale, currency, { today: '', yesterday: '' });
    return currency === 'USD' ? <>{sum(amount)}<span className="sr-only"> USD</span></> : money(amount);
  };
  const { people, first, list, records, currencies, database, ratesDate, errors } = data;
  const size = database.bytes < 1e6 ? [database.bytes / 1e3, 'kilobyte'] as const : [database.bytes / 1e6, 'megabyte'] as const;
  const units = (value: number, unit: string, digits = 0) =>
    new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: digits }).format(value);
  const ratesOld = ratesAreOld(ratesDate);
  const icon = { size: 20, 'aria-hidden': true } as const;

  return (
    <div className="admin" data-stale={stale || undefined}>
      <ul className="facts">
        <Fact icon={<UsersRound {...icon} />} color="teal" label={t('admin.accounts')} value={brief(people.total)}>{t('admin.newWeek', { count: brief(people.newWeek) })}</Fact>
        <Fact icon={<Activity {...icon} />} color="sky" label={t('admin.active')} value={brief(people.active.week)}>{t('admin.week')}</Fact>
        <Fact icon={<ReceiptText {...icon} />} color="violet" label={t('admin.recordsTotal')} value={brief(records.total)}>{t('admin.newToday', { count: brief(records.today) })}</Fact>
      </ul>

      <section ref={card} className="card members">
        <h2>{t('admin.members')}<span className="members__status" aria-hidden="true">{t('admin.status')}</span></h2>
        <ul key={first} data-turned={turned || undefined}>
          {list.map((person, i) => {
            const at = person.seenAt || person.joinedAt;
            return (
              <li key={person.id} style={{ '--i': i } as object}>
                <button type="button" onClick={() => setChosen(person)}>
                  <Avatar user={person} />
                  <span className="members__who"><strong>{fullName(person)}</strong> <span><Clock size={16} aria-hidden="true" /><span className="sr-only">{t('admin.seen')} </span>{moment(at)}</span></span>
                  <span className="members__side">
                    <Status person={person} />
                    <span className="members__sum" data-minus={person.balance < 0 || undefined}><DollarSign currency={person.currency} /><span className="sr-only">{t('admin.balance')} </span>{balance(person.balance, person.currency)}</span>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
        {(first > 0 || people.total > list.length) && (
          <div className="members__pages">
            <p role="status">{t('admin.shown', { from: number.format(first + 1), to: number.format(first + list.length), total: number.format(people.total) })}</p>
            <Pages page={page} count={Math.max(page, Math.ceil(people.total / PEOPLE_PAGE))} onPage={turn} />
          </div>
        )}
      </section>
      {chosen && <PersonSheet person={chosen} balance={balance(chosen.balance, chosen.currency)} moment={moment} onClose={() => setChosen(null)} onDone={onChange} />}

      {/* Rarely needed, so it is closed until something is wrong. */}
      <details className="card system" open={errors.day > 0 || ratesOld}>
        <summary>{t('admin.system')}<ChevronDown {...icon} /></summary>
        <dl>
          <Part icon={errors.day ? <TriangleAlert {...icon} /> : <CircleCheck {...icon} />} color={errors.day ? 'coral' : 'green'} label={t('admin.errors')} value={brief(errors.week)} note={t('admin.week')} />
          <Part icon={<Database {...icon} />} color="violet" label={t('admin.database')} value={units(size[0], size[1], 1)} note={t('admin.speed', { time: units(database.ms, 'millisecond') })} />
          <Part icon={<Banknote {...icon} />} color={ratesOld ? 'coral' : 'amber'} label={t('admin.rates')} value={ratesDate ? format.shortDay(ratesDate) : t('admin.none')} note={t(ratesOld ? 'admin.old' : 'admin.current')} />
          <Part icon={<MonitorSmartphone {...icon} />} color="teal" label={t('admin.devices')} value={brief(data.sessions)} note={t('admin.signedIn')} />
          <Part icon={<Ban {...icon} />} color={data.blocked ? 'coral' : 'slate'} label={t('admin.blocked')} value={brief(data.blocked)} note={t('admin.blockedNote')} />
          <Part icon={<Coins {...icon} />} color="green" label={t('admin.currencies')} value={number.format(currencies.length)} note={currencies.map(({ currency, people: count }) => `${currency} ${number.format(count)}`).join(', ')} />
        </dl>
        {errors.latest.length > 0 && (
          <div className="failures">
            <h2>{t('admin.latestErrors')}</h2>
            <ul>
              {errors.latest.map(({ id, at, place, message }) => (
                <li key={id}><strong>{place}</strong><time dateTime={new Date(at).toISOString()}>{time.format(at)}</time><p>{message}</p></li>
              ))}
            </ul>
          </div>
        )}
        <p className="admin__note">{t('admin.note')} {plural('admin.keep', 30)}</p>
      </details>
    </div>
  );
}
