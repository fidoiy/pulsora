import { ChevronRight, Plus, SkipForward } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'wouter';
import { DEBTS, NEEDS } from '../../shared/categories';
import { DUE_SOON, REPAID_BY, type Debt } from '../../shared/debts';
import { addDays } from '../../shared/dates';
import { goalColor, LIMIT_CHOICES, LIMIT_ICONS, LIMIT_IDEAS, type GoalIcon, type LimitIdea } from '../../shared/goals';
import { amountToInput, currencyDecimals, parseAmount } from '../../shared/money';
import { NEARLY, type Limit } from '../../shared/limits';
import { LENDING } from '../../shared/pages';
import { EVERY, type Every } from '../../shared/repeats';
import type { Category, Repeat } from '../../shared/types';
import { checkCategory, checkTransaction, LIMITS } from '../../shared/validation';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { useDevice } from '../lib/device';
import { today, useFormat } from '../lib/format';
import { Fold } from './Cover';
import { DateField } from './DateField';
import { CategoryGlyph, CategoryIcon } from './icons';
import { useEditor } from './Layout';
import { Amount, AmountInput, AskDelete, Button, Field, FormError, Select, Sheet, TrashButton } from './ui';

/** The last day that can be planned */
export const FAR = '2099-12-31';

export const EVERY_NAMES = { week: 'plans.week', month: 'plans.month', year: 'plans.year' } as const;

export const useDebts = () => useResource<{ debts: Debt[] }>(LENDING ? '/debts' : null, useData().version);
export const useRepeats = () => useResource<{ repeats: Repeat[] }>(LENDING ? '/repeats' : null, useData().version);

/** How much of a limit is spent, or of a goal is saved */
export const Bar = ({ share, percent, said, state }: { share: number; /** Stands after the bar */ percent?: string; /** The same in words, for those who listen */ said: string; /** Close to its limit, or over it */ state?: 'near' | 'late' }) => (
  <span className="plan__bar" data-state={state}>
    <span aria-hidden="true"><i style={{ width: `${Math.min(share, 1) * 100}%` }} /></span>
    {percent && <small aria-hidden="true">{percent}</small>}
    <span className="sr-only">{said}</span>
  </span>
);

/** One line of a plan: what it is, what is said about it, its sum, and under them how far it is. */
export function Row({ icon, title, sub, late, sum, bar, label, onOpen, children }: {
  icon: ReactNode; title: string; sub: string; /** Its day has passed, or its limit is used up */ late?: boolean; sum?: string; /** How far it is, for all the width */ bar?: ReactNode; label?: string; onOpen: () => void; children?: ReactNode;
}) {
  return (
    <li className="plan">
      <button type="button" className="row" onClick={onOpen}>
        {icon}
        <span className="row__text">
          <span className="plan__line">
            <span className="row__title">{label && <span className="sr-only">{label}: </span>}{title}</span>
            {sum && <span className="plan__sum" aria-hidden={bar ? true : undefined}><Amount text={sum} /></span>}
          </span>
          <span className="row__sub" data-late={late || undefined}>{sub}</span>
        </span>
        {bar}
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
  const percent = format.percent(share);
  return (
    <Row icon={<CategoryIcon category={category} />} title={categoryName(category)} late={over} onOpen={onOpen}
      sub={t(over ? 'plans.over' : 'plans.left', { sum: format.brief(Math.abs(limit - spent)) })} sum={percent}
      bar={<Bar share={share} said={t('plans.share', { percent })} state={over ? 'late' : share >= NEARLY ? 'near' : undefined} />} />
  );
}

/** On the first page: debts and records whose day has come (LENDING) */
export function Reminders() {
  const { t } = useI18n();
  const debts = useDebts().data?.debts ?? [];
  const repeats = useRepeats().data?.repeats ?? [];
  if (!debts.length && !repeats.length) return null;
  const now = today();
  return (
    <section className="reminders">
      <Link href="/plans" className="reminders__head"><h2>{t('plans.title')}</h2><ChevronRight size={16} aria-hidden="true" /></Link>
      <ul className="settings__group plans__list">
        {repeats.filter(({ next }) => next <= now).map((repeat) => <DueRow key={repeat.id} repeat={repeat} />)}
        {debts.filter(({ due }) => due && due <= addDays(now, DUE_SOON)).map((debt) => <DebtRow key={`${debt.side}${debt.person}`} debt={debt} />)}
      </ul>
    </section>
  );
}

/** Sends a change of a plan, and tells what happened. */
export function useSave(onClose: () => void) {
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
  const [confirming, setConfirming] = useState(false);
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
      action={!confirming && <TrashButton label={t('common.delete')} disabled={busy} onClick={() => setConfirming(true)} />}>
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
        <footer className="editor__foot" data-asking={confirming || undefined}>
          {confirming ? <AskDelete key="confirm" question={t('plans.confirmRepeat')} busy={busy} onCancel={() => setConfirming(false)} onDelete={() => void save(() => api(`/repeats/${repeat.id}`, { method: 'DELETE' }), t('plans.repeatDeleted'))} />
            : <Button key="save" type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('common.save')}</Button>}
        </footer>
      </form>
    </Sheet>
  );
}

export const pictureOf = (icon: GoalIcon) => ({ icon, color: goalColor(icon) });

/** On the tile that adds a goal or a category of one's own */
export const OwnIcon = () => <span className="tile tile--small" data-color="slate" aria-hidden="true"><Plus size={16} /></span>;

/** The name and the picture of what a person adds in a window of the plans: a goal, or a category for a limit. The colour comes with the picture. */
export function OwnName({ label, placeholder, name, icons, picture, error, onName, onPicture }: {
  label: string; placeholder?: string; name: string; icons: readonly GoalIcon[]; picture: GoalIcon; error: string | null; onName: (name: string) => void; onPicture: (icon: GoalIcon) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <div className="name-row">
        <CategoryIcon category={pictureOf(picture)} />
        <Field label={label} name="ownName" value={name} maxLength={LIMITS.category} placeholder={placeholder} autoComplete="off" error={error} onChange={(event) => onName(event.target.value)} />
      </div>
      <fieldset className="choices">
        <legend>{t('categoryPage.icon')}</legend>
        <div className="icon-grid">
          {icons.map((one) => (
            <label key={one} className="icon-choice">
              <input type="radio" name="ownIcon" aria-label={t('categoryPage.iconOption', { name: t(`icons.${one}`) })} checked={one === picture} onChange={() => onPicture(one)} />
              <span><CategoryGlyph name={one} size={20} color={goalColor(one)} /></span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

/** How much a category may take in a month. Without a category it is picked here, or a new one is made together with its limit. */
export function LimitEditor({ category: given, onClose }: { category?: Category; onClose: () => void }) {
  const { t, error: errorText, categoryName } = useI18n();
  const { categories } = useData();
  const format = useFormat();
  const decimals = currencyDecimals(format.currency);
  // A debt cannot be spent less on. What is easiest to cut comes first, and in each kind what is used most.
  const free = (categories.data?.categories ?? [])
    .filter((one) => one.type === 'expense' && !one.limit && !DEBTS.expense.includes(one.slug ?? '') && (one.slug !== 'otherExpense' || one.name))
    .sort((a, b) => NEEDS.indexOf(b.need ?? 'want') - NEEDS.indexOf(a.need ?? 'want') || b.count - a.count);
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  // What a person made is not offered here: it is found by its name.
  const shown = free.filter((one) => one.slug).slice(0, LIMIT_CHOICES);
  const ideas = (Object.keys(LIMIT_IDEAS) as LimitIdea[])
    .filter((one) => !categories.data?.categories.some((other) => other.type === 'expense' && (other.limit || other.slug) && same(categoryName(other), t(`limitIdeas.${one}`))))
    .slice(0, LIMIT_CHOICES - shown.length);
  const [id, setId] = useState<string>(given?.id ?? shown[0]?.id ?? ideas[0] ?? '');
  const category = given ?? shown.find((one) => one.id === id);
  const idea = ideas.find((one) => one === id);
  /** A category of one's own opens its name and picture in the same window, as a goal does. */
  const own = !category && !idea;
  const [name, setName] = useState('');
  const [picture, setPicture] = useState<GoalIcon>(LIMIT_ICONS[0]);
  const [amount, setAmount] = useState(given?.limit ? amountToInput(given.limit, decimals) : '');
  const { error, setError, busy, save } = useSave(onClose);
  const [confirming, setConfirming] = useState(false);
  const write = (to: Category, limit: number | null, message: string) => save(() => api(`/categories/${to.id}`, {
    method: 'PUT', body: { name: categoryName(to), keepName: true, icon: to.icon, color: to.color, need: to.need, limit, currency: format.currency },
  }), message);
  function submit(event: FormEvent) {
    event.preventDefault();
    const limit = parseAmount(amount, decimals);
    if (!limit) return setError({ code: 'amount_required', field: 'limit' });
    const wanted = idea ? t(`limitIdeas.${idea}`) : name;
    // One that is not among the choices but is there already gets the limit, instead of a second one of the same name.
    const known = category ?? free.find((one) => same(categoryName(one), wanted));
    if (known) return void write(known, limit, t('plans.limitSaved'));
    const checked = checkCategory(idea ? { name: wanted, ...pictureOf(idea), need: LIMIT_IDEAS[idea], limit } : { name, ...pictureOf(picture), need: 'want', limit });
    if (!checked.ok) return setError({ code: checked.error, field: checked.field });
    void save(() => api('/categories', { method: 'POST', body: { ...checked.value, type: 'expense', forLimit: true } }), t('plans.limitSaved'));
  }
  return (
    <Sheet title={given ? categoryName(given) : t('plans.newLimit')} onClose={onClose} dock narrow
      action={given?.limit && !confirming && <TrashButton label={t('plans.removeLimit')} disabled={busy} onClick={() => setConfirming(true)} />}>
      <form className="editor" onSubmit={submit} noValidate>
        <div className="editor__body">
          {!given && (
            <fieldset className="choices">
              <legend>{t('editor.category')}</legend>
              <div className="choices__grid">
                {shown.map((one) => (
                  <label key={one.id} className="choice">
                    <input type="radio" name="limited" checked={one.id === category?.id} onChange={() => { setId(one.id); setError(null); }} />
                    <span className="choice__box"><CategoryIcon category={one} small /><span className="choice__name">{categoryName(one)}</span></span>
                  </label>
                ))}
                {ideas.map((one) => (
                  <label key={one} className="choice">
                    <input type="radio" name="limited" checked={one === id} onChange={() => { setId(one); setError(null); }} />
                    <span className="choice__box"><CategoryIcon category={pictureOf(one)} small /><span className="choice__name">{t(`limitIdeas.${one}`)}</span></span>
                  </label>
                ))}
                <label className="choice choice--own">
                  <input type="radio" name="limited" checked={own} onChange={() => { setId(''); setError(null); }} />
                  <span className="choice__box"><OwnIcon /><span className="choice__name">{t('plans.ownCategory')}</span></span>
                </label>
              </div>
            </fieldset>
          )}
          {!given && (
            <Fold hidden={!own}>
              <OwnName label={t('categoryPage.name')} name={name} icons={LIMIT_ICONS} picture={picture} error={error?.field === 'name' ? errorText(error.code) : null} onName={(value) => { setName(value); setError(null); }} onPicture={setPicture} />
            </Fold>
          )}
          <div>
            <AmountInput label={t('plans.limit')} currency={format.currency} value={amount} error={error?.field === 'limit' ? errorText(error.code) : null} autoFocus={Boolean(given)} onChange={setAmount} />
            <p className="goal__next">{t('plans.limitHint')}</p>
          </div>
          <FormError>{error && !['limit', 'name'].includes(error.field ?? '') ? errorText(error.code) : null}</FormError>
        </div>
        <footer className="editor__foot" data-asking={confirming || undefined}>
          {confirming ? <AskDelete key="confirm" question={t('plans.confirmLimit')} busy={busy} onCancel={() => setConfirming(false)} onDelete={() => void write(category!, null, t('plans.limitRemoved'))} />
            : <Button key="save" type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('common.save')}</Button>}
        </footer>
      </form>
    </Sheet>
  );
}
