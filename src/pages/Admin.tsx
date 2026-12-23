import { Activity, Ban, Banknote, CalendarPlus, ChevronLeft, ChevronRight, CircleCheck, CircleDollarSign, Clock, Coins, Database, MonitorSmartphone, ReceiptText, RefreshCw, Timer, Trash2, TriangleAlert, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { daysBetween, toDateString } from '../../shared/dates';
import type { AdminReport } from '../../shared/types';
import { fullName, LIMITS, PEOPLE_PAGE } from '../../shared/validation';
import { Avatar } from '../components/Avatar';
import { Button, LoadError, PasswordField, Sheet, Skeleton } from '../components/ui';
import { useI18n } from '../i18n';
import { api, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { createFormat, today, useFormat } from '../lib/format';
import { passwordKey } from '../lib/password';
import { useSession } from '../lib/session';

/** The bank sets no rates on days off; older than this means they stopped arriving. */
const OLD_RATES = 10;

/** One number about the whole service. */
function Fact({ icon, color, label, value, children }: { icon: ReactNode; color: string; label: string; value: string; children: ReactNode }) {
  return (
    <li className="card" data-color={color}>
      <h2>{icon}<span>{label}</span></h2>
      <p><strong>{value}</strong> <span>{children}</span></p>
    </li>
  );
}

type Person = AdminReport['list'][number];

/** Asks for the admin's own password, so an unlocked computer is not enough to erase somebody. */
function DeletePerson({ person, onClose, onDone }: { person: Person; onClose: () => void; onDone: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const { notify } = useData();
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
  return (
    <Sheet title={t('admin.removeTitle')} onClose={onClose} dock>
      <form className="editor" onSubmit={remove} noValidate>
        <div className="editor__body">
          <div className="members__chosen"><Avatar user={person} /><p><strong>{fullName(person)}</strong><span>{t('admin.removeText')}</span></p></div>
          <PasswordField label={t('admin.yourPassword')} name="confirm" autoComplete="current-password" autoFocus value={password}
            maxLength={LIMITS.passwordMax} error={error ? errorText(error) : null} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <footer className="editor__foot">
          <Button variant="line" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="danger" className="grow" busy={busy} busyLabel={t('common.deleting')}>{t('common.delete')}</Button>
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
      <button type="button" className="round-btn" aria-label={t('admin.back')} disabled={page === 1} onClick={() => onPage(page - 1)}><ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" /></button>
      <div className="pages__numbers">
        <span className="pages__mark" style={{ '--at': page - start } as object} />
        {Array.from({ length: shown }, (_, i) => start + i).map((n) => (
          <button key={n} type="button" aria-label={t('admin.page', { number: n })} aria-current={n === page ? 'page' : undefined} onClick={() => n !== page && onPage(n)}>{n}</button>
        ))}
      </div>
      <button type="button" className="round-btn" aria-label={t('admin.next')} disabled={page === count} onClick={() => onPage(page + 1)}><ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" /></button>
    </nav>
  );
}

export default function Admin() {
  const { t, locale } = useI18n();
  const [page, setPage] = useState(1);
  const [turned, setTurned] = useState(false);
  const report = useResource<AdminReport>(`/admin?offset=${-new Date().getTimezoneOffset()}&page=${page}`, 0);
  const { data } = report;
  // The last person of the last page was deleted, or somebody left.
  if (data && page > 1 && !data.list.length && data.first === (page - 1) * PEOPLE_PAGE) setPage(page - 1);
  const [readAt, setReadAt] = useState<string | null>(null);
  useEffect(() => {
    if (data) setReadAt(new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date()));
  }, [data, locale]);
  return (
    <>
      <header className="page-head page-head--icon admin__head">
        <h1>{t('admin.title')}</h1>
        <p role="status">{readAt && t('admin.updated', { time: readAt })}</p>
        <button type="button" className="round-btn" aria-label={t('admin.refresh')} disabled={report.loading} onClick={report.reload}>
          <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" />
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
  const { user } = useSession();
  const [chosen, setChosen] = useState<Person | null>(null);
  const { t, plural, locale } = useI18n();
  const format = useFormat();
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const time = useMemo(() => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), [locale]);
  const withYear = useMemo(() => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }), [locale]);
  /** "Today", "Yesterday", "Dec 3" or "Nov 18, 2025" */
  const day = (at: number) => {
    const date = toDateString(new Date(at));
    if (daysBetween(date, today()) < 2) return format.day(date);
    return date.slice(0, 4) === today().slice(0, 4) ? format.shortDay(date) : withYear.format(at);
  };
  const balance = (amount: number, currency: string) =>
    createFormat(locale, currency, { today: '', yesterday: '' }).money(amount);
  const { people, first, list, records, currencies, database, ratesDate, errors } = data;
  const size = database.bytes < 1e6 ? [database.bytes / 1e3, 'kilobyte'] as const : [database.bytes / 1e6, 'megabyte'] as const;
  const units = (value: number, unit: string, digits = 0) =>
    new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: digits }).format(value);
  const ratesOld = !ratesDate || daysBetween(ratesDate, today()) > OLD_RATES;
  const icon = { size: 18, strokeWidth: 1.75, 'aria-hidden': true } as const;

  return (
    <div className="admin" data-stale={stale || undefined}>
      <ul className="facts">
        <Fact icon={<UsersRound {...icon} />} color="teal" label={t('admin.accounts')} value={number.format(people.total)}>
          {t('admin.newWeek', { count: number.format(people.newWeek) })}
        </Fact>
        <Fact icon={<Activity {...icon} />} color="sky" label={t('admin.active')} value={number.format(people.active.week)}>
          {t('admin.activeNote', { day: number.format(people.active.day), month: number.format(people.active.month) })}
        </Fact>
        <Fact icon={<ReceiptText {...icon} />} color="violet" label={t('admin.recordsTotal')} value={number.format(records.total)}>
          {t('admin.newToday', { count: number.format(records.today) })}
        </Fact>
        <Fact icon={errors.day ? <TriangleAlert {...icon} /> : <CircleCheck {...icon} />} color={errors.day ? 'coral' : 'green'} label={t('admin.errors')} value={number.format(errors.day)}>
          {t('admin.errorsWeek', { count: number.format(errors.week) })}
        </Fact>
      </ul>

      <section ref={card} className="card members">
        <h2 data-color="teal"><UsersRound {...icon} /><span>{t('admin.members')}</span><span className="members__count">{number.format(people.total)}</span></h2>
        <p className="members__head" aria-hidden="true"><span>{t('admin.name')}</span><span>{t('admin.balance')}</span><span>{t('admin.joined')}</span><span>{t('admin.seen')}</span><span /></p>
        <ul key={first} aria-label={t('admin.members')} data-turned={turned || undefined}>
          {list.map((person, i) => {
            const { id, name, lastName, avatar, currency, balance: amount, joinedAt, seenAt } = person;
            return (
            <li key={id} style={{ '--i': i } as object}>
              <Avatar user={{ name, avatar }} />
              <strong>{fullName({ name, lastName })}</strong>
              <span className="members__sum" data-minus={amount < 0 || undefined}>{currency === 'USD' && <CircleDollarSign size={14} strokeWidth={1.75} aria-hidden="true" />}<span className="sr-only">{t('admin.balance')} </span>{balance(amount, currency)}</span>
              <span className="members__date"><CalendarPlus size={14} strokeWidth={1.75} aria-hidden="true" /><span className="sr-only">{t('admin.joined')} </span>{day(joinedAt)}</span>
              <span className="members__date"><Clock size={14} strokeWidth={1.75} aria-hidden="true" /><span className="sr-only">{t('admin.seen')} </span>{day(seenAt || joinedAt)}</span>
              {id !== user?.id && (
                <button type="button" className="members__delete" aria-label={t('admin.remove', { name: fullName({ name, lastName }) })} onClick={() => setChosen(person)}>
                  <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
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
      {chosen && <DeletePerson person={chosen} onClose={() => setChosen(null)} onDone={onChange} />}

      <div className="state">
        <section className="card">
          <h2>{t('admin.database')}</h2>
          <dl>
            <div data-color="sky"><dt><Timer {...icon} />{t('admin.speed')}</dt><dd>{units(database.ms, 'millisecond')}</dd></div>
            <div data-color="violet"><dt><Database {...icon} />{t('admin.size')}</dt><dd>{units(size[0], size[1], 1)}</dd></div>
            <div data-color={ratesOld ? 'coral' : 'amber'}>
              <dt><Banknote {...icon} />{t('admin.rates')}</dt>
              <dd>{ratesDate ? format.shortDay(ratesDate) : t('admin.none')}{ratesDate && ratesOld ? ` · ${t('admin.old')}` : ''}</dd>
            </div>
          </dl>
        </section>
        <section className="card">
          <h2>{t('admin.access')}</h2>
          <dl>
            <div data-color="teal"><dt><MonitorSmartphone {...icon} />{t('admin.sessions')}</dt><dd>{number.format(data.sessions)}</dd></div>
            <div data-color={data.blocked ? 'coral' : 'slate'}><dt><Ban {...icon} />{t('admin.blocked')}</dt><dd>{number.format(data.blocked)}</dd></div>
            <div data-color="green"><dt><Coins {...icon} />{t('admin.currencies')}</dt><dd>{currencies.map(({ currency, people: count }) => `${currency} ${number.format(count)}`).join(', ')}</dd></div>
          </dl>
        </section>
      </div>

      {errors.latest.length > 0 && (
        <section className="card failures">
          <h2>{t('admin.latestErrors')}</h2>
          <ul>
            {errors.latest.map(({ id, at, place, message }) => (
              <li key={id}><strong>{place}</strong><time dateTime={new Date(at).toISOString()}>{time.format(at)}</time><p>{message}</p></li>
            ))}
          </ul>
        </section>
      )}
      <p className="admin__note">{t('admin.note')} {plural('admin.keep', 30)}</p>
    </div>
  );
}
