import { ChevronRight, SkipForward } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'wouter';
import { DUE_SOON, REPAID_BY, type Debt } from '../../shared/debts';
import { addDays } from '../../shared/dates';
import { amountToInput, currencyDecimals, parseAmount } from '../../shared/money';
import { EVERY, type Every } from '../../shared/repeats';
import type { Category, Repeat, Summary } from '../../shared/types';
import { checkTransaction, LIMITS } from '../../shared/validation';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { useDevice } from '../lib/device';
import { today, useFormat } from '../lib/format';
import { INSIDE } from './Back';
import { DateField } from './DateField';
import { CategoryIcon } from './icons';
import { useEditor } from './Layout';
import { Amount, AmountInput, Button, Field, FormError, Select, Sheet, TrashButton } from './ui';

/** The last day that can be planned */
export const FAR = '2099-12-31';
/** From this share on a limit is shown on the first page. */
const NEARLY = 0.8;

export const EVERY_NAMES = { week: 'plans.week', month: 'plans.month', year: 'plans.year' } as const;

export const useDebts = () => useResource<{ debts: Debt[] }>('/debts', useData().version);
export const useRepeats = () => useResource<{ repeats: Repeat[] }>('/repeats', useData().version);

export interface Limit { category: Category; spent: number; limit: number; share: number }
/** The limits of this month, the fullest first */
export function limitsOf(categories: Category[], summary: Summary): Limit[] {
  const spent = new Map(summary.categories.filter(({ type }) => type === 'expense').map(({ categoryId, amount }) => [categoryId, amount]));
  return categories.flatMap((category) => (category.limit ? [{ category, limit: category.limit, spent: spent.get(category.id) ?? 0, share: (spent.get(category.id) ?? 0) / category.limit }] : []))
    .sort((a, b) => b.share - a.share);
}

/** One line of a plan: what it is, what is said about it, and its sum. */
function Row({ icon, title, sub, late, sum, share, label, onOpen, children }: {
  icon: ReactNode; title: string; sub: string; /** Its day has passed, or its limit is used up */ late?: boolean; sum: string; share?: number; label?: string; onOpen: () => void; children?: ReactNode;
}) {
  return (
    <li className="plan">
      <button type="button" className="row" onClick={onOpen}>
        {icon}
        <span className="row__text">
          <span className="row__title">{label && <span className="sr-only">{label}: </span>}{title}</span>
          <span className="row__sub" data-late={late || undefined}>{sub}</span>
          {share !== undefined && <span className="plan__bar" data-late={late || undefined} aria-hidden="true"><i style={{ width: `${Math.min(share, 1) * 100}%` }} /></span>}
        </span>
        <span className="plan__sum"><Amount text={sum} /></span>
      </button>
      {children}
    </li>
  );
}

export function DebtRow({ debt }: { debt: Debt }) {
  const { t } = useI18n();
  const { categories } = useData();
  const format = useFormat();
  const openEditor = useEditor();
  const { side, person, left, total, due } = debt;
  const category = categories.data?.categories.find(({ slug }) => slug === REPAID_BY[side]);
  const said = [t(side === 'owe' ? 'plans.owe' : 'plans.owed'), due && t('plans.until', { date: format.dayBrief(due) }), left < total && t('plans.ofTotal', { sum: format.number(total) })];
  return (
    <Row icon={<CategoryIcon category={category ?? { icon: 'handshake', color: 'teal' }} />} title={person || t('plans.noName')} sub={said.filter(Boolean).join(' · ')} late={due !== null && due < today()}
      sum={format.number(left)} label={t(side === 'owe' ? 'plans.payBack' : 'plans.gotBack')}
      onOpen={() => openEditor({ type: side === 'owe' ? 'expense' : 'income', draft: { categoryId: category?.id ?? null, person, amount: left, currency: format.currency } })} />
  );
}

/** A record on its day: a press opens the form with everything filled in. */
export function DueRow({ repeat }: { repeat: Repeat }) {
  const { t, error: errorText } = useI18n();
  const { changed, notify } = useData();
  const { offline } = useDevice();
  const openEditor = useEditor();
  const [busy, setBusy] = useState(false);
  const format = useFormat();
  const { icon, title } = useName(repeat);
  async function skip() {
    setBusy(true);
    try {
      await api(`/repeats/${repeat.id}/next`, { method: 'POST', body: { from: repeat.next } });
      notify(t('plans.skipped'));
      changed();
    } catch (reason) {
      notify(errorText(errorCode(reason)));
    }
    setBusy(false);
  }
  return (
    <Row icon={icon} title={title} sub={`${format.dayBrief(repeat.next)} · ${t(EVERY_NAMES[repeat.every])}`} late={repeat.next < today()} sum={format.moneyIn(repeat.amount, repeat.currency)} label={t('plans.record')}
      onOpen={() => openEditor({ type: repeat.type, draft: { ...repeat, date: repeat.next, repeat: { id: repeat.id, from: repeat.next } } })}>
      {/* The plan moves on only on the server. */}
      <button type="button" className="round-btn" aria-label={`${t('plans.skip')}: ${title}`} title={t('plans.skip')} disabled={busy || offline} onClick={skip}><SkipForward size={20} aria-hidden="true" /></button>
    </Row>
  );
}

function useName({ categoryId, note }: Pick<Repeat, 'categoryId' | 'note'>) {
  const { t, categoryName } = useI18n();
  const category = useData().categoryById.get(categoryId ?? '');
  return { icon: <CategoryIcon category={category} />, title: note || (category ? categoryName(category) : t('common.uncategorized')) };
}

export function RepeatRow({ repeat, onOpen }: { repeat: Repeat; onOpen: () => void }) {
  const { t } = useI18n();
  const format = useFormat();
  const { icon, title } = useName(repeat);
  return (
    <Row icon={icon} title={title} sub={`${format.dayBrief(repeat.next)} · ${t(EVERY_NAMES[repeat.every])}`} late={repeat.next < today()} sum={(repeat.type === 'income' ? '+' : '−') + format.moneyIn(repeat.amount, repeat.currency)} label={t('common.edit')} onOpen={onOpen} />
  );
}

export function LimitRow({ limit: { category, spent, limit, share }, onOpen }: { limit: Limit; onOpen: () => void }) {
  const { t, categoryName } = useI18n();
  const format = useFormat();
  const over = spent > limit;
  return (
    <Row icon={<CategoryIcon category={category} />} title={categoryName(category)} late={over} share={share} label={t('plans.limit')}
      sub={over ? t('plans.over', { sum: format.number(spent - limit) }) : t('plans.leftOf', { sum: format.number(limit - spent) })}
      sum={format.percent(share)} onOpen={onOpen} />
  );
}

/** On the first page, for those who plan anything: what waits today, and the way to the rest. */
export function Reminders({ summary }: { summary: Summary }) {
  const { t } = useI18n();
  const { categories } = useData();
  const debts = useDebts().data?.debts;
  const repeats = useRepeats().data?.repeats;
  const [picked, setPicked] = useState<Category | null>(null);
  if (!debts || !repeats || !categories.data) return null;
  const limits = limitsOf(categories.data.categories, summary);
  if (!debts.length && !repeats.length && !limits.length) return null;
  const now = today();
  return (
    <section className="reminders">
      <Link href="/plans" state={INSIDE} className="reminders__head"><h2>{t('plans.title')}</h2><ChevronRight size={16} aria-hidden="true" /></Link>
      <ul className="settings__group plans__list">
        {repeats.filter(({ next }) => next <= now).map((repeat) => <DueRow key={repeat.id} repeat={repeat} />)}
        {debts.filter(({ due }) => due && due <= addDays(now, DUE_SOON)).map((debt) => <DebtRow key={`${debt.side}${debt.person}`} debt={debt} />)}
        {limits.filter(({ share }) => share >= NEARLY).map((limit) => <LimitRow key={limit.category.id} limit={limit} onOpen={() => setPicked(limit.category)} />)}
      </ul>
      {picked && <LimitEditor category={picked} onClose={() => setPicked(null)} />}
    </section>
  );
}

/** Sends a change of a plan, and tells what happened. */
function useSave(onClose: () => void) {
  const { changed, notify } = useData();
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(action: () => Promise<unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      changed();
      notify(message);
      onClose();
    } catch (reason) {
      setError({ code: errorCode(reason), field: reason instanceof ApiError ? reason.field : undefined });
      setBusy(false);
    }
  }
  return { error, setError, busy, save };
}

export function EverySelect<T extends Every | ''>({ value, onChange, children }: { value: T; onChange: (value: T) => void; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <Select label={t('plans.every')} value={value} onChange={(next) => onChange(next as T)}>
      {children}
      {EVERY.map((one) => <option key={one} value={one}>{t(EVERY_NAMES[one])}</option>)}
    </Select>
  );
}

/** Changes the sum, the day and the text of a record that comes again. Its records made before stay as they are. */
export function RepeatEditor({ repeat, onClose }: { repeat: Repeat; onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const decimals = currencyDecimals(repeat.currency);
  const [amount, setAmount] = useState(amountToInput(repeat.amount, decimals));
  const [every, setEvery] = useState<Every>(repeat.every);
  const [next, setNext] = useState(repeat.next);
  const [note, setNote] = useState(repeat.note);
  const { error, setError, busy, save } = useSave(onClose);
  const fieldError = (field: string) => (error?.field === field ? errorText(error.code) : null);
  function submit(event: FormEvent) {
    event.preventDefault();
    const { type, categoryId, wallet, need, currency } = repeat;
    const checked = checkTransaction({ type, categoryId, wallet, need, note, amount: parseAmount(amount, decimals), date: next }, FAR);
    if (!checked.ok) return setError({ code: checked.error, field: checked.field });
    const { date, ...value } = checked.value;
    void save(() => api(`/repeats/${repeat.id}`, { method: 'PUT', body: { ...value, currency, every, next: date, day: date === repeat.next ? repeat.day : undefined } }), t('editor.updated'));
  }
  return (
    <Sheet title={t('plans.repeat')} onClose={onClose}
      action={<TrashButton label={t('common.delete')} disabled={busy} onClick={() => save(() => api(`/repeats/${repeat.id}`, { method: 'DELETE' }), t('plans.repeatDeleted'))} />}>
      <form className="editor" onSubmit={submit} noValidate>
        <div className="editor__body">
          <AmountInput label={t('editor.amount')} currency={repeat.currency} value={amount} error={fieldError('amount')} onChange={setAmount} />
          <EverySelect value={every} onChange={setEvery} />
          <div className="editor__pair">
            <DateField label={t('plans.nextDay')} value={next} min="1970-01-01" max={FAR} error={fieldError('date')} onChange={setNext} />
            <Field label={t('editor.note')} name="note" value={note} maxLength={LIMITS.note} placeholder={t('editor.notePlaceholder')} autoComplete="off" error={fieldError('note')} onChange={(event) => setNote(event.target.value)} />
          </div>
          <FormError>{error && !['amount', 'date', 'note'].includes(error.field ?? '') ? errorText(error.code) : null}</FormError>
        </div>
        <footer className="editor__foot"><Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('common.save')}</Button></footer>
      </form>
    </Sheet>
  );
}

/** How much a category may take in a month. Without a category it is picked here. */
export function LimitEditor({ category: given, onClose }: { category?: Category; onClose: () => void }) {
  const { t, error: errorText, categoryName } = useI18n();
  const { categories } = useData();
  const format = useFormat();
  const decimals = currencyDecimals(format.currency);
  const free = (categories.data?.categories ?? []).filter((one) => one.type === 'expense' && !one.limit);
  const [id, setId] = useState(given?.id ?? free[0]?.id ?? '');
  const category = given ?? free.find((one) => one.id === id);
  const [amount, setAmount] = useState(given?.limit ? amountToInput(given.limit, decimals) : '');
  const { error, setError, busy, save } = useSave(onClose);
  const write = (limit: number | null, message: string) => save(() => api(`/categories/${category!.id}`, {
    method: 'PUT', body: { name: categoryName(category!), keepName: true, icon: category!.icon, color: category!.color, need: category!.need, limit, currency: format.currency },
  }), message);
  function submit(event: FormEvent) {
    event.preventDefault();
    const limit = parseAmount(amount, decimals);
    if (!limit) return setError({ code: 'amount_required', field: 'limit' });
    if (category) void write(limit, t('plans.limitSaved'));
  }
  return (
    <Sheet title={given ? categoryName(given) : t('plans.newLimit')} onClose={onClose}
      action={given?.limit && <TrashButton label={t('plans.removeLimit')} disabled={busy} onClick={() => write(null, t('plans.limitRemoved'))} />}>
      <form className="editor" onSubmit={submit} noValidate>
        <div className="editor__body">
          {!given && (
            <Select label={t('editor.category')} value={id} onChange={setId}>
              {free.map((one) => <option key={one.id} value={one.id}>{categoryName(one)}</option>)}
            </Select>
          )}
          <AmountInput label={t('plans.limit')} currency={format.currency} value={amount} error={error?.field === 'limit' ? errorText(error.code) : null} autoFocus onChange={setAmount} />
          <p className="plans__hint">{t('plans.limitHint')}</p>
          <FormError>{error && error.field !== 'limit' ? errorText(error.code) : null}</FormError>
        </div>
        <footer className="editor__foot"><Button type="submit" className="grow" disabled={busy || !category} busy={busy} busyLabel={t('common.saving')}>{t('common.save')}</Button></footer>
      </form>
    </Sheet>
  );
}
