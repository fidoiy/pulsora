import { Activity, ArrowDown, ArrowUp, ArrowUpDown, Ban, Banknote, CalendarDays, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleDollarSign, Clock, Coins, Database, Mail, MonitorSmartphone, ReceiptText, RefreshCw, Search, Trash2, TriangleAlert, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation } from 'wouter';
import { daysBetween, toDateString } from '../../shared/dates';
import type { AdminReport } from '../../shared/types';
import { fullName, LIMITS, PEOPLE_PAGE, PEOPLE_SIZES } from '../../shared/validation';
import { Avatar } from '../components/Avatar';
import { PageBack } from '../components/Back';
import { Button, LoadError, PasswordField, Select, Sheet, Skeleton, TrashButton } from '../components/ui';
import { useI18n } from '../i18n';
import { agoFormat, compactNumber, dateFormat, DIGITS } from '../i18n/intl';
import { api, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { clock, createFormat, today, useFormat } from '../lib/format';
import { passwordKey } from '../lib/password';
import { useSearch } from '../lib/records';
import { useSession } from '../lib/session';

/** The bank sets no rates on days off; older than this means they stopped arriving. */
const OLD_RATES = 10;
/** 21:47: shorter than 09:47 PM, so it fits beside a balance. */
const CLOCK = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;

const two = (value: number) => String(value).padStart(2, '0');
/** "06.06.26 • 15:45", the same in every language (the owner, 2026-12-25) */
const stamp = (time: number) => {
  const at = new Date(time);
  return `${two(at.getDate())}.${two(at.getMonth() + 1)}.${two(at.getFullYear() % 100)} • ${clock(at)}`;
};

const ratesAreOld = (date: string | null) => !date || daysBetween(date, today()) > OLD_RATES;

/** Whether the email of a person is confirmed, in words. */
function Status({ person }: { person: Pick<AdminReport['list'][number], 'verified'> }) {
  const { t } = useI18n();
  return <span className="status" data-verified={person.verified ? '' : undefined}>{t(person.verified ? 'admin.verified' : 'admin.unverified')}</span>;
}

/** One number about the whole service. */
function Fact({ icon, color, label, value, children }: { icon: ReactNode; color: string; label: string; value: string; children: ReactNode }) {
  return <li data-color={color}><i>{icon}</i><h2>{label}</h2><strong>{value}</strong><span>{children}</span></li>;
}

type Person = AdminReport['list'][number];

/** What the table shows: the filters, empty for everything, the column it is sorted by and how many rows it has. */
interface View { visit: string; status: string; sort: 'seen' | 'balance' | 'joined'; up: boolean; size: number }
const EVERYONE: View = { visit: '', status: '', sort: 'seen', up: false, size: PEOPLE_PAGE };

/** A colour of their own for everyone, always the same. */
const COLORS = ['amber', 'sky', 'violet', 'coral', 'green', 'pink', 'teal', 'blue'];
const colorOf = (id: string) => COLORS[[...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7) % COLORS.length];
const Face = ({ person }: { person: Person }) => <span className="members__face" data-color={colorOf(person.id)}><Avatar user={person} /><Activeness person={person} /></span>;

/** Nobody came for this long: the same week as in the number of the active. */
const IDLE = 7 * 86_400_000;
const isIdle = (person: Person) => Date.now() - (person.seenAt || person.joinedAt) > IDLE;

/** A dot on the photo: green for those who came in the last 7 days, red for the others. */
function Activeness({ person }: { person: Person }) {
  const { t } = useI18n();
  const idle = isIdle(person);
  return <span className="members__dot" data-active={!idle || undefined} title={t(idle ? 'admin.idle' : 'admin.here')}><span className="sr-only">{t(idle ? 'admin.idle' : 'admin.here')}</span></span>;
}

/** The name, with a red mark when the email is not confirmed. */
function PersonName({ person }: { person: Person }) {
  const { t } = useI18n();
  const reason = !person.verified && t('admin.unverified');
  return (
    <strong className="members__name">
      <span>{fullName(person)}</span>
      {reason && <span className="members__mark" title={reason}><CircleAlert size={16} aria-hidden="true" /><span className="sr-only">{reason}</span></span>}
    </strong>
  );
}

/** What is known about a person, in tiles like those of a record. On a phone the email already stands under the name. */
function PersonParts({ person, email, moment }: { person: Person; email?: boolean; moment: (at: number) => string }) {
  const { t, plural, locale } = useI18n();
  const icon = { size: 16, 'aria-hidden': true } as const;
  const sum = createFormat(locale, person.currency, { today: '', yesterday: '' }).money(person.balance);
  const parts = [
    ...(email ? [{ name: t('auth.email'), value: person.email, icon: <Mail {...icon} />, color: 'violet' }] : []),
    { name: t('admin.balance'), value: <span className="members__sum" data-minus={person.balance < 0 || undefined}>{sum}</span>, icon: <CircleDollarSign {...icon} />, color: 'sky' },
    { name: t('admin.status'), value: <Status person={person} />, icon: person.verified ? <CircleCheck {...icon} /> : <CircleAlert {...icon} />, color: person.verified ? 'green' : 'coral' },
    { name: t('admin.devices'), value: plural('admin.onDevices', person.devices), icon: <MonitorSmartphone {...icon} />, color: 'teal' },
    { name: t('admin.seen'), value: <span data-idle={isIdle(person) || undefined}>{moment(person.seenAt || person.joinedAt)}</span>, icon: <Clock {...icon} />, color: 'amber' },
    { name: t('admin.joined'), value: stamp(person.joinedAt), icon: <CalendarDays {...icon} />, color: 'pink' },
  ];
  return <dl className="parts">{parts.map(({ name, value, icon: mark, color }) => <div key={name} data-color={color}><dt>{mark}{name}</dt><dd>{value}</dd></div>)}</dl>;
}

/** A person on a phone: the photo and the name, and under them everything else, which opens in place. */
function PersonRow({ person, moment, onRemove }: { person: Person; moment: (at: number) => string; onRemove: () => void }) {
  const { t } = useI18n();
  const { user } = useSession();
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  return (
    <div className="members__open" data-open={open || undefined}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Face person={person} /><span className="members__who"><PersonName person={person} /> <span className="members__email">{person.email}</span></span></button>
      <div className="members__fold" inert={!open}>
        <div>
          <PersonParts person={person} moment={moment} />
          {/* One's own account is deleted only on its own page: the server refuses it here. */}
          <Button variant="quiet" onClick={person.id === user?.id ? () => navigate('/account') : onRemove}><Trash2 size={20} aria-hidden="true" />{t('settings.deleteAccount')}</Button>
        </div>
      </div>
    </div>
  );
}

/** The window of one person. Deleting asks for the admin's own password, so an unlocked computer is not enough to erase somebody. */
function PersonSheet({ person, removing, moment, onClose, onDone }: { person: Person; /** Opens with the question about deleting */ removing: boolean; moment: (at: number) => string; onClose: () => void; onDone: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const { notify } = useData();
  const [, navigate] = useLocation();
  const [asking, setAsking] = useState(removing);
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
  if (!asking) {
    return (
      <Sheet key="person" title={t('admin.user')} onClose={onClose}
        action={<TrashButton label={t('settings.deleteAccount')} onClick={() => (person.id === user?.id ? navigate('/account') : setAsking(true))} />}>
        <div className="details person">
          <Avatar user={person} />
          <p className="person__name">{fullName(person)}</p>
          <PersonParts person={person} email moment={moment} />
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

/** The first page, the last one and those beside the open one; null is a gap. */
function pagesOf(page: number, count: number): (number | null)[] {
  const from = page <= 3 ? 1 : page - 1;
  const to = page >= count - 2 ? count : page + 1;
  const near = Array.from({ length: count }, (_, i) => i + 1).filter((n) => n === 1 || n === count || (n >= Math.min(from, count - 2) && n <= Math.max(to, 3)));
  return near.flatMap((n, i) => (i && n - near[i - 1]! > 1 ? [null, n] : [n]));
}

function Pages({ page, count, onPage }: { page: number; count: number; onPage: (page: number) => void }) {
  const { t } = useI18n();
  return (
    <nav className="pages" aria-label={t('admin.pages')}>
      <button type="button" aria-label={t('admin.back')} disabled={page === 1} onClick={() => onPage(page - 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
      {pagesOf(page, count).map((n, i) => (n === null
        ? <span key={`gap ${i}`} aria-hidden="true">…</span>
        : <button key={n} type="button" data-far={(n !== page && n !== 1 && n !== count) || undefined} aria-label={t('admin.page', { number: n })} aria-current={n === page ? 'page' : undefined} onClick={() => n !== page && onPage(n)}>{n}</button>))}
      <button type="button" aria-label={t('admin.next')} disabled={page === count} onClick={() => onPage(page + 1)}><ChevronRight size={16} aria-hidden="true" /></button>
    </nav>
  );
}

export default function Admin() {
  const { t, plural, locale } = useI18n();
  const [page, setPage] = useState(1);
  const [turned, setTurned] = useState(false);
  const [turns, setTurns] = useState(0);
  const { text, setText, search } = useSearch();
  const [view, setView] = useState(EVERYONE);
  const asked = new URLSearchParams({ offset: String(-new Date().getTimezoneOffset()), page: String(page), size: String(view.size), sort: view.sort });
  for (const [name, value] of [['up', view.up ? '1' : ''], ['visit', view.visit], ['status', view.status], ['q', search]] as const) if (value) asked.set(name, value);
  const report = useResource<AdminReport>(`/admin?${asked}`, 0);
  const { data } = report;
  // The last person of the last page was deleted, or somebody left.
  if (data && page > 1 && !data.list.length && data.first === (page - 1) * view.size) setPage(page - 1);
  const [readAt, setReadAt] = useState<string | null>(null);
  useEffect(() => {
    if (data) setReadAt(dateFormat(locale, { ...CLOCK }).format(new Date()));
  }, [data, locale]);
  const problem = !data ? null : data.errors.day ? plural('admin.failed', data.errors.day) : ratesAreOld(data.ratesDate) ? t('admin.ratesOld') : null;
  return (
    <>
      <header className="page-head page-head--icon admin__head">
        <PageBack />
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
      {report.data ? <Report data={report.data} page={page} text={text} onText={(next) => { setText(next); setTurned(false); setPage(1); }} turned={turned} stale={report.loading && report.data.first === (page - 1) * view.size} view={view} onView={(next) => { setView({ ...view, ...next }); setTurned(false); setPage(1); }} onChange={report.reload} onPage={(next) => { setTurned(true); setPage(next); }} /> : !report.error && <Skeleton rows={6} />}
    </>
  );
}

function Report({ data, page, text, onText, turned, stale, view, onView, onChange, onPage }: {
  data: AdminReport; page: number; text: string; onText: (text: string) => void; /** People come in one by one only after a page was turned */ turned: boolean; stale: boolean; view: View; onView: (next: Partial<View>) => void; onChange: () => void; onPage: (page: number) => void;
}) {
  const card = useRef<HTMLElement>(null);
  // Another page is read from its top.
  const turn = (next: number) => {
    if (card.current!.getBoundingClientRect().top < 0) card.current!.scrollIntoView();
    onPage(next);
  };
  const [chosen, setChosen] = useState<{ person: Person; removing: boolean } | null>(null);
  const { t, plural, locale } = useI18n();
  const format = useFormat();
  const number = useMemo(() => new Intl.NumberFormat(DIGITS), []);
  /** 1,234 or 1.2M: three numbers share one row on a phone. */
  const short = useMemo(() => compactNumber(locale), [locale]);
  const brief = (value: number) => (value < 1e4 ? number.format(value) : short(value));
  const time = useMemo(() => dateFormat(locale, { day: 'numeric', month: 'short', ...CLOCK }), [locale]);
  /** "Today • 21:47", "Yesterday • 21:47" or "06.06.26 • 15:45" */
  const moment = (at: number) => {
    const date = toDateString(new Date(at));
    return daysBetween(date, today()) < 2 ? `${format.day(date)} • ${clock(new Date(at))}` : stamp(at);
  };
  const ago = useMemo(() => agoFormat(locale), [locale]);
  /** The name of a column that sorts: down first, then up. */
  const sorter = (sort: View['sort'], name: string) => {
    const on = view.sort === sort;
    const Icon = !on ? ArrowUpDown : view.up ? ArrowUp : ArrowDown;
    return <button type="button" aria-pressed={on} onClick={() => onView({ sort, up: on && !view.up })}>{name}<Icon size={12} aria-hidden="true" /></button>;
  };
  const { people, first, found, list, records, currencies, database, ratesDate, errors } = data;
  const size = database.bytes < 1e6 ? [database.bytes / 1e3, 'kilobyte'] as const : [database.bytes / 1e6, 'megabyte'] as const;
  const units = (value: number, unit: string, digits = 0) =>
    new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: digits }).format(value);
  const ratesOld = ratesAreOld(ratesDate);
  const icon = { size: 20, 'aria-hidden': true } as const;

  return (
    <div className="admin" data-stale={stale || undefined}>
      <ul className="card facts">
        <Fact icon={<UsersRound {...icon} />} color="teal" label={t('admin.accounts')} value={brief(people.total)}>{t('admin.newWeek', { count: brief(people.newWeek) })}</Fact>
        <Fact icon={<Activity {...icon} />} color="sky" label={t('admin.active')} value={brief(people.active.week)}>{t('admin.week')}</Fact>
        <Fact icon={<ReceiptText {...icon} />} color="violet" label={t('admin.recordsTotal')} value={brief(records.total)}>{t('admin.newToday', { count: brief(records.today) })}</Fact>
      </ul>

      <section ref={card} className="card members">
        <h2 className="sr-only">{t('admin.members')}</h2>
        <div className="members__tools">
          <div className="members__filters">
            <div data-on={view.visit || undefined}><CalendarDays size={16} aria-hidden="true" /><Select label={t('admin.activity')} value={view.visit} onChange={(visit) => onView({ visit })}>
              <option value="">{t('admin.anyTime')}</option><option value="active">{t('admin.activeWeek')}</option><option value="idle">{t('admin.idleWeek')}</option>
            </Select></div>
            <div data-on={view.status || undefined}><CircleCheck size={16} aria-hidden="true" /><Select label={t('admin.status')} value={view.status} onChange={(status) => onView({ status })}>
              <option value="">{t('admin.anyStatus')}</option><option value="verified">{t('admin.verified')}</option><option value="unverified">{t('admin.unverified')}</option>
            </Select></div>
            {/* On a computer the names of the columns sort. */}
            <div className="members__sorting" data-on={view.sort !== EVERYONE.sort || undefined}><ArrowUpDown size={16} aria-hidden="true" /><Select label={t('admin.sorting')} value={view.sort} onChange={(sort) => onView({ sort: sort as View['sort'], up: false })}>
              <option value="seen">{t('admin.sortSeen')}</option><option value="balance">{t('admin.sortBalance')}</option><option value="joined">{t('admin.sortJoined')}</option>
            </Select></div>
          </div>
          <label className="search">
            <span className="sr-only">{t('admin.search')}</span>
            <Search size={20} aria-hidden="true" />
            <input type="search" value={text} maxLength={100} placeholder={t('admin.search')} onChange={(event) => onText(event.target.value)} />
          </label>
        </div>
        <div className="members__tray">
        <div className="members__columns">
          <span>{t('admin.name')}</span><span>{t('admin.status')}</span>{sorter('balance', t('admin.balance'))}<span data-wide>{t('auth.email')}</span><span>{t('admin.devices')}</span>{sorter('seen', t('admin.visit'))}<span data-wide>{sorter('joined', t('admin.joinedShort'))}</span>
        </div>
        {!list.length && <p className="empty-line" role="status">{t('overview.notFound')}</p>}
        <ul key={`${first} ${view.sort} ${view.up}`} data-turned={turned || undefined}>
          {list.map((person, i) => {
            return (
              <li key={person.id} style={{ '--i': i } as object}>
                <button type="button" onClick={() => setChosen({ person, removing: false })}>
                  <span className="members__person"><Face person={person} /><span className="members__who"><PersonName person={person} /></span></span>
                  <span className="members__cell members__status" data-verified={person.verified ? '' : undefined}>{person.verified ? <CircleCheck size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}<span className="members__level">{t(person.verified ? 'admin.verified' : 'admin.unverified')}</span></span>
                  <span className="members__cell members__sum" data-minus={person.balance < 0 || undefined}><span className="sr-only">{t('admin.balance')} </span><span className="members__unit">{person.currency === 'USD' ? '$' : person.currency}</span> <span className="members__level">{createFormat(locale, person.currency, { today: '', yesterday: '' }).number(person.balance)}</span></span>
                  <span className="members__cell" data-wide title={person.email}><span className="members__long">{person.email}</span></span>
                  <span className="members__cell"><MonitorSmartphone size={16} aria-hidden="true" /><span aria-hidden="true">{person.devices}</span> <span className="sr-only">{plural('admin.onDevices', person.devices)}</span></span>
                  <span className="members__cell" title={stamp(person.seenAt || person.joinedAt)} data-idle={isIdle(person) || undefined}>{ago(person.seenAt || person.joinedAt)}</span>
                  <span className="members__cell" data-wide title={stamp(person.joinedAt)}>{ago(person.joinedAt)}</span>
                </button>
                <PersonRow person={person} moment={moment} onRemove={() => setChosen({ person, removing: true })} />
              </li>
            );
          })}
        </ul>
        </div>
        {(first > 0 || found > PEOPLE_PAGE) && (
          <div className="members__pages">
            <p className="sr-only" role="status">{t('admin.shown', { from: number.format(first + 1), to: number.format(first + list.length), total: number.format(found) })}</p>
            <div className="members__rows"><span aria-hidden="true">{t('admin.rows')}:</span><Select label={t('admin.rows')} value={String(view.size)} onChange={(size) => onView({ size: Number(size) })}>{PEOPLE_SIZES.map((size) => <option key={size}>{size}</option>)}</Select></div>
            <Pages page={page} count={Math.max(page, Math.ceil(found / view.size))} onPage={turn} />
          </div>
        )}
      </section>
      {chosen && <PersonSheet {...chosen} moment={moment} onClose={() => setChosen(null)} onDone={onChange} />}

      {/* Always open, at the bottom of the page. */}
      <section className="card system">
        <h2 className="sr-only">{t('admin.system')}</h2>
        <ul className="facts">
          <Fact icon={errors.day ? <TriangleAlert {...icon} /> : <CircleCheck {...icon} />} color={errors.day ? 'coral' : 'green'} label={t('admin.errors')} value={brief(errors.week)}>{t('admin.week')}</Fact>
          <Fact icon={<Database {...icon} />} color="violet" label={t('admin.database')} value={units(size[0], size[1], 1)}>{t('admin.speed', { time: units(database.ms, 'millisecond') })}</Fact>
          <Fact icon={<Banknote {...icon} />} color={ratesOld ? 'coral' : 'amber'} label={t('admin.rates')} value={ratesDate ? format.shortDay(ratesDate) : t('admin.none')}>{t(ratesOld ? 'admin.old' : 'admin.current')}</Fact>
          <Fact icon={<MonitorSmartphone {...icon} />} color="teal" label={t('admin.devices')} value={brief(data.sessions)}>{t('admin.week')}</Fact>
          <Fact icon={<Ban {...icon} />} color={data.blocked ? 'coral' : 'slate'} label={t('admin.blocked')} value={brief(data.blocked)}>{t('admin.blockedNote')}</Fact>
          <Fact icon={<Coins {...icon} />} color="green" label={t('admin.currencies')} value={number.format(currencies.length)}>{currencies.map(({ currency, people: count }) => `${currency} ${number.format(count)}`).join(', ')}</Fact>
        </ul>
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
      </section>
    </div>
  );
}
