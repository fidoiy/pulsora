import { Calendar, CalendarClock, Coins, NotebookText, Pencil, Plus, Tag, UserRound, WalletCards } from 'lucide-react';
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { latestToday } from '../../shared/dates';
import { DEBT_STEP, DEBTS, isOffered, type Need } from '../../shared/categories';
import { amountToInput, convert, currencyDecimals, parseAmount } from '../../shared/money';
import { LENDING } from '../../shared/pages';
import { nextDate, recordIdOf, type Every } from '../../shared/repeats';
import type { Category, Frequent, Transaction, TransactionType, Transfer } from '../../shared/types';
import { checkTransaction, LIMITS } from '../../shared/validation';
import type { WalletId } from '../../shared/wallets';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { useDevice } from '../lib/device';
import { frequentPath } from '../lib/early';
import { today, useFormat } from '../lib/format';
import { useSession } from '../lib/session';
import { CategoryEditor } from './CategoryEditor';
import { DateField } from './DateField';
import { CategoryGlyph, CategoryIcon, ExpenseIcon, IncomeIcon } from './icons';
import { NEED_COLORS, NeedIcon, NeedPicker } from './NeedPicker';
import { EverySelect, FAR, useDebts } from './Plans';
import { Amount, AmountInput, Button, Field, FormError, LoadError, Segmented, Sheet, Skeleton, TrashButton, comeIntoView } from './ui';
import { walletName, WalletPicker } from './Wallets';

export interface EditorTarget {
  type: TransactionType;
  transaction?: Transaction;
  /** A transfer instead of a record: a saved one, or a new one from this wallet */
  transfer?: Transfer | { from: WalletId };
  /** What a new record begins with. `repeat`: it is the one of that day, and its plan is there already; `every`: it will come again */
  draft?: Partial<Pick<Transaction, 'amount' | 'currency' | 'categoryId' | 'note' | 'wallet' | 'need' | 'person' | 'date'>> & { every?: Every; repeat?: { id: string; from: string } };
}

/** With whom a debt is, and until when. The names of open debts are offered, so one person is not written in two ways. */
function DebtFields({ person, due, begins, personError, dueError, onPerson, onDue }: {
  person: string; due: string; /** Only a debt that begins has a day to be given back */ begins: boolean; personError: string | null; dueError: string | null; onPerson: (value: string) => void; onDue: (value: string) => void;
}) {
  const { t } = useI18n();
  const names = useId();
  const debts = useDebts().data?.debts ?? [];
  return (
    <div className="debt-fields" data-alone={begins ? undefined : ''}>
      <Field label={t('editor.person')} name="person" value={person} maxLength={LIMITS.name} list={names} autoComplete="off" placeholder={t('editor.notePlaceholder')} error={personError} onChange={(event) => onPerson(event.target.value)} />
      <datalist id={names}>{[...new Set(debts.map((debt) => debt.person).filter(Boolean))].map((name) => <option key={name} value={name} />)}</datalist>
      {begins && <DateField label={t('editor.due')} value={due} min="1970-01-01" max={FAR} optional error={dueError} onChange={onDue} />}
    </div>
  );
}

/** Everything about one record, only to read. */
function Details({ record, title }: { record: Transaction; title: string }) {
  const { t, categoryName } = useI18n();
  const { categoryById, wallets } = useData();
  const format = useFormat();
  const category = record.categoryId ? categoryById.get(record.categoryId) : undefined;
  const amount = (record.type === 'income' ? '+' : '−') + format.number(record.amount);
  const purse = wallets.data?.wallets.find((one) => one.id === record.wallet);
  const need = record.type === 'expense' ? record.need ?? category?.need : null;
  const icon = { size: 16, 'aria-hidden': true } as const;
  const parts: { name: string; value: ReactNode; icon: ReactNode; color: string; wide?: boolean }[] = [
    { name: t('editor.category'), value: category ? categoryName(category) : t('common.uncategorized'), icon: <Tag {...icon} />, color: category?.color ?? 'slate' },
    { name: t('editor.date'), value: format.day(record.date), icon: <Calendar {...icon} viewBox="0 -.8 24 24" />, color: 'sky' },
  ];
  // Says nothing new to someone who has only cash.
  if (record.wallet !== 'cash' || (wallets.data?.wallets.length ?? 0) > 1) {
    parts.push({ name: t(record.type === 'income' ? 'wallet.received' : 'wallet.paid'), value: walletName(t, record.wallet, purse?.name), icon: <WalletCards {...icon} />, color: 'violet' });
  }
  if (purse && purse.currency !== record.currency && record.walletAmount !== null) {
    parts.push({ name: t('wallet.onCard'), value: <Amount text={format.moneyIn(record.walletAmount, purse.currency)} />, icon: <Coins {...icon} />, color: 'green' });
  }
  if (need) parts.push({ name: t('needs.short'), value: t(`needs.${need}`), icon: <NeedIcon need={need} />, color: NEED_COLORS[need] });
  if (record.person) parts.push({ name: t('editor.person'), value: record.person, icon: <UserRound {...icon} />, color: 'teal' });
  if (record.due) parts.push({ name: t('editor.due'), value: format.day(record.due), icon: <CalendarClock {...icon} />, color: 'amber' });
  if (record.note) parts.push({ name: t('editor.note'), value: record.note, icon: <NotebookText {...icon} />, color: 'pink', wide: true });
  return (
    <div className="details" tabIndex={0} role="group" aria-label={title}>
      <span className="details__icon" data-color={category?.color ?? 'slate'}><CategoryIcon category={category} size={24} /></span>
      <p className="details__amount" data-type={record.type} style={{ '--length': amount.length } as object}><Amount text={amount} /> <span>{format.unitOf(record.currency)}</span></p>
      <dl className="parts">
        {parts.map(({ name, value, icon, color, wide }) => <div key={name} data-color={color} data-wide={wide}><dt>{icon}{name}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
  );
}

/** What the person writes down again and again: a press asks only what it was paid from. Nobody sets this up, and nobody sees it before there is any. */
function Quick({ records, busy, nameOf, onAdd }: { records: Frequent[]; busy: boolean; nameOf: (record: Frequent) => string; onAdd: (record: Frequent) => void }) {
  const { t } = useI18n();
  const { categoryById } = useData();
  const format = useFormat();
  return (
    <ul className="chips quick" aria-label={t('editor.often')}>
      {records.map((record) => {
        const category = categoryById.get(record.categoryId ?? '');
        return (
          <li key={JSON.stringify(record)}>
            <button type="button" disabled={busy} onClick={() => onAdd(record)}>
              <CategoryIcon category={category} size={16} /><span className="sr-only">{t('plans.record')}: </span><span>{nameOf(record)}</span><b><Amount text={format.number(record.amount)} /></b>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The choices of an expense with a debt picked, never seen: only their height matters. */
function Longest({ ref, categories }: { ref: Ref<HTMLDivElement>; categories: Category[] }) {
  const all = categories.filter((c) => c.type === 'expense' && (c.name || c.slug !== 'otherExpense'));
  const debts = all.filter((c) => DEBTS.expense.includes(c.slug ?? ''));
  const both = debts.length === 2;
  return (
    <div ref={ref} className="longest" inert aria-hidden="true">
      <div className="choices__grid">
        {(both ? all.slice(1) : all).map(({ id }) => <span key={id} className="choice__box"><span className="tile tile--small" /><span className="choice__name">&nbsp;</span></span>)}
        <span className="choice__box choice__add"><Plus size={16} /><span className="choice__name">&nbsp;</span></span>
        {both && <div className="debt-pick"><Segmented label="" value={null} options={[{ value: 'debt', label: '\u00a0' }]} onChange={() => {}} /></div>}
      </div>
      <NeedPicker value="must" onChange={() => {}} />
    </div>
  );
}

export function TransactionEditor({ target, onClose }: { target: EditorTarget; onClose: () => void }) {
  const { t, error: errorText, categoryName } = useI18n();
  const { user } = useSession();
  const { version, categories, wallets, changed, notify } = useData();
  const { offline } = useDevice();
  const existing = target.transaction;
  const draft = target.draft;

  const [type, setType] = useState<TransactionType>(existing?.type ?? target.type);
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? draft?.categoryId ?? null);
  const [date, setDate] = useState(existing?.date ?? draft?.date ?? today());
  const [picked, setPicked] = useState<WalletId | null>(existing?.wallet ?? draft?.wallet ?? null);
  // A new record goes where the latest one went.
  const purses = wallets.data?.wallets ?? [];
  const wallet = picked ?? purses.reduce<{ id: WalletId; usedAt: number }>((last, one) => (one.usedAt > last.usedAt ? one : last), { id: 'cash', usedAt: 0 }).id;
  const purse = purses.find(({ id }) => id === wallet);
  // Money is typed in the currency of the card it comes from.
  const currency = purse?.currency ?? existing?.currency ?? user!.currency;
  const decimals = currencyDecimals(currency);
  const [amount, setAmount] = useState(() => (existing ? amountToInput(currency === existing.currency ? existing.amount : existing.walletAmount ?? existing.amount, decimals)
    : !draft?.amount ? '' : draft.currency === currency ? amountToInput(draft.amount, decimals)
    // The sum of a debt is in the currency of the person, and the card may have another.
    : draft.currency === user!.currency && purse ? amountToInput(convert(draft.amount, 1 / purse.rate, 1), decimals) : ''));
  function pickWallet(id: WalletId) {
    setPicked(id);
    const next = purses.find((one) => one.id === id);
    const sum = parseAmount(amount, decimals);
    // A saved record keeps its worth when it moves to a card in another currency; a new one keeps the number just typed.
    if (existing && sum && purse && next && next.currency !== purse.currency) setAmount(amountToInput(convert(sum, purse.rate / next.rate, 1), currencyDecimals(next.currency)));
  }
  const [note, setNote] = useState(existing?.note ?? draft?.note ?? '');
  const [person, setPerson] = useState(existing?.person ?? draft?.person ?? '');
  const [due, setDue] = useState(existing?.due ?? '');
  const [every, setEvery] = useState<Every | ''>(draft?.repeat ? '' : draft?.every ?? '');
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  // A record opens to be read; the pencil turns the same window into the form.
  const [reading, setReading] = useState(Boolean(existing));
  const form = useRef<HTMLFormElement>(null);
  // The same for every try, so a try whose answer was lost never leaves a second record.
  const [newId] = useState(() => (draft?.repeat ? recordIdOf(draft.repeat.id, draft.repeat.from) : crypto.randomUUID()));
  const [repeatId] = useState(() => crypto.randomUUID());
  /** The name of the version this form makes, also the same for every try */
  const [rev] = useState(() => crypto.randomUUID());
  /** The record is saved, though something after it is not yet */
  const written = useRef(false);
  // The pencil leaves the page together with the details, so the keyboard moves on to the form.
  useEffect(() => {
    if (existing && !reading) form.current?.focus({ preventScroll: true });
  }, [existing, reading]);
  const [busy, setBusy] = useState<'save' | 'quick' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const ask = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (confirming) ask.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [confirming]);
  // While managing, a press on a category opens it for changes instead of picking it.
  const [managing, setManaging] = useState(false);
  const [categoryForm, setCategoryForm] = useState<{ category?: Category } | null>(null);

  // A record keeps its category even when that one is not offered any more.
  const kept = existing?.categoryId ?? draft?.categoryId;
  const usable = useMemo(() => categories.data?.categories.filter((c) => isOffered(c) || c.id === kept), [categories.data, kept]);
  const options = useMemo(() => usable?.filter((c) => c.type === type), [usable, type]);
  // Nothing picked means "Other", so it is not offered itself, unless it was given a name of its own. An old record without a category stays as it is until one is picked.
  const other = options?.find((c) => c.slug === (type === 'income' ? 'otherIncome' : 'otherExpense'));
  const offered = options?.filter((c) => c !== other || c.name);
  // Both kinds of debt stand behind one tile. If one was deleted, the other is a category like any else.
  const pair = options?.filter((c) => DEBTS[type].includes(c.slug ?? ''));
  const debts = pair?.length === 2 ? pair : undefined;
  const chosenId = categoryId ?? (existing && existing.type === type ? null : other?.id ?? null);
  const debt = debts?.find((c) => c.id === chosenId);
  // An expense is as needed as its category, until its owner says otherwise.
  const [pickedNeed, setPickedNeed] = useState<Need | null>(existing?.need ?? draft?.need ?? null);
  const chosen = options?.find((c) => c.id === chosenId);
  const plain = !existing && !draft;
  // Only what can still be added: its card may have been removed meanwhile.
  const often = useResource<{ frequent: Frequent[] }>(plain ? frequentPath() : null, version).data?.frequent
    .filter((one) => one.type === type && (!one.categoryId || usable?.some(({ id }) => id === one.categoryId)) && purses.some(({ id }) => id === one.wallet)) ?? [];
  const need = pickedNeed ?? chosen?.need ?? null;
  const step = DEBT_STEP[chosen?.slug ?? ''];
  const fieldError = (field: string) => (error?.field === field ? errorText(error.code) : null);

  // The window is always as tall as the longest form, an expense with a debt, so nothing jumps when the type or the category changes.
  const grid = useRef<HTMLDivElement>(null);
  const longest = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  /** The tallest row of what is added often: the other type may have none, and the window stays as tall */
  const quick = useRef(0);
  const ready = Boolean(options) && !reading;
  useLayoutEffect(() => {
    const measure = () => {
      if (!grid.current || !longest.current || !room.current) return;
      const needs = grid.current.closest('.editor__body')!.querySelector(':scope > .need-pick');
      const gap = parseFloat(getComputedStyle(needs?.parentElement ?? grid.current.closest('.editor__body')!).rowGap) || 0;
      const debtFields = grid.current.closest('.editor__body')!.querySelector<HTMLElement>(':scope > .debt-fields');
      const chips = grid.current.closest('.editor__body')!.querySelector<HTMLElement>(':scope > .quick');
      const row = chips ? chips.offsetHeight + gap : 0;
      quick.current = Math.max(quick.current, row);
      const used = row + grid.current.offsetHeight + (needs ? (needs as HTMLElement).offsetHeight + gap : 0) + (debtFields ? debtFields.offsetHeight + gap : 0);
      const [tiles, picker] = longest.current.children as unknown as HTMLElement[];
      room.current.style.height = `${Math.max(0, quick.current + tiles!.offsetHeight + picker!.offsetHeight + gap - used)}px`;
    };
    if (!ready) return;
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(grid.current!);
    for (const part of longest.current!.children) watch.observe(part);
    return () => watch.disconnect();
  }, [ready, type, step, often.length]);
  const changeType = (next: TransactionType) => {
    setType(next);
    setCategoryId(null);
  };

  async function run(id: NonNullable<typeof busy>, action: () => Promise<{ transaction?: Transaction } | null | undefined | void>, message: string) {
    setBusy(id);
    setError(null);
    try {
      const result = await action();
      changed();
      notify(message, result?.transaction?.id);
      onClose();
    } catch (reason) {
      setError({ code: errorCode(reason), field: reason instanceof ApiError ? reason.field : undefined });
      setBusy(null);
      // Changed elsewhere: refresh what is behind the form.
      if (['not_found', 'invalid_category', 'wallet_not_found', 'currency_changed', 'record_changed'].includes(errorCode(reason)) || written.current) changed();
    }
  }

  const added = t(type === 'income' ? 'editor.addedIncome' : 'editor.addedExpense');
  /** What was pressed among the often added, until its wallet is chosen */
  const [asked, setAsked] = useState<Frequent | null>(null);
  const oftenName = (record: Frequent) => {
    const category = usable?.find(({ id }) => id === record.categoryId);
    return record.note || (category ? categoryName(category) : t('common.uncategorized'));
  };
  const oftenPurse = (record: Frequent) => purses.find(({ id }) => id === record.wallet)!;
  async function addOften(record: Frequent, id: WalletId) {
    if (busy) return;
    const from = oftenPurse(record);
    const to = purses.find((one) => one.id === id)!;
    // The server takes a sum in the currency of the card or of the person; the sum of another card is turned into the second.
    const same = from.currency === to.currency || from.currency === user!.currency;
    const sum = same ? { amount: record.amount, currency: from.currency } : { amount: convert(record.amount, from.rate, 1), currency: user!.currency };
    await run('quick', () => api<{ transaction?: Transaction }>('/transactions', { method: 'POST', body: { ...record, ...sum, wallet: id, date, id: newId, rev } }), added);
    // Only a refusal leaves the form open, and it stands there.
    setAsked(null);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const checked = checkTransaction(
      { type, amount: parseAmount(amount, decimals), categoryId: chosenId, date, note, wallet, need: pickedNeed, person: step ? person : '', due: step === 'begun' ? due : null },
      today() > latestToday(Date.now()) ? latestToday(Date.now()) : today(),
    );
    if (!checked.ok) return setError({ code: checked.error, field: checked.field });
    void run(
      'save',
      async () => {
        const result = await api<{ transaction?: Transaction }>(existing ? `/transactions/${existing.id}` : '/transactions', {
          method: existing ? 'PUT' : 'POST', body: { ...checked.value, currency, id: existing ? undefined : newId, rev, seen: existing?.rev },
        });
        written.current = true;
        const { date, person: _, due: __, ...value } = checked.value;
        const day = Number(date.slice(8));
        if (every) await api(`/repeats/${repeatId}`, { method: 'PUT', body: { ...value, currency, every, day, next: nextDate(every, date, day) } });
        if (draft?.repeat) await api(`/repeats/${draft.repeat.id}/next`, { method: 'POST', body: { from: draft.repeat.from } });
        return result;
      },
      existing ? t('editor.updated') : added,
    );
  }

  const title = existing && reading ? t(existing.type === 'income' ? 'common.income' : 'common.expense') : existing
    ? t(type === 'income' ? 'editor.editIncome' : 'editor.editExpense')
    : t(type === 'income' ? 'editor.newIncome' : 'editor.newExpense');
  const amountError = fieldError('amount');
  // Asked under the details as well as under the form.
  const question = (
    <Fragment key="confirm">
      <p className="editor__confirm">{t('editor.confirmDelete')}</p>
      <Button variant="danger" busy={busy === 'delete'} busyLabel={t('common.deleting')}
        onClick={() => run('delete', () => api(`/transactions/${existing!.id}`, { method: 'DELETE' }), t('editor.deleted'))}>
        {t('common.delete')}
      </Button>
      <Button variant="line" autoFocus={!reading} onClick={() => setConfirming(false)}>{t('common.cancel')}</Button>
    </Fragment>
  );

  return (
    <>
      <Sheet title={title} onClose={onClose} action={existing && !confirming && <>
        <TrashButton label={t('common.delete')} disabled={busy !== null} onClick={() => setConfirming(true)} />
        {reading && (
          <button type="button" className="round-btn" aria-label={t('common.edit')} onClick={() => setReading(false)}>
            <Pencil size={20} aria-hidden="true" />
          </button>
        )}
      </>}>
        {existing && reading ? <>
          <Details record={existing} title={title} />
          {/* Always here and closed, so it opens and closes smoothly. */}
          <div ref={ask} className="ask" data-open={confirming || undefined}>
            <footer className="editor__foot"><FormError>{error ? errorText(error.code) : null}</FormError>{question}</footer>
          </div>
        </> : <form ref={form} tabIndex={-1} onSubmit={save} noValidate className="editor" data-turned={existing ? '' : undefined}>
          <div className="editor__body">
            <Segmented
              label={t('editor.type')}
              value={type}
              onChange={changeType}
              options={[
                { value: 'income', label: t('common.income'), icon: <IncomeIcon className="stat__icon" data-tone="income" size={16} aria-hidden="true" /> },
                { value: 'expense', label: t('common.expense'), icon: <ExpenseIcon className="stat__icon" data-tone="expense" size={16} aria-hidden="true" /> },
              ]}
            />

            <AmountInput label={t('editor.amount')} currency={currency} value={amount} error={amountError} autoFocus={!existing && !draft?.amount} calculator onChange={setAmount} />

            {often.length > 0 && <Quick records={often} busy={busy !== null} nameOf={oftenName} onAdd={(record) => (purses.length > 1 ? setAsked(record) : void addOften(record, record.wallet))} />}

            <div className="category-field">
              <fieldset className="choices">
                <legend>{t('editor.category')}</legend>
                {offered ? (
                  <div ref={grid} className="choices__grid">
                    {(managing ? offered : offered.filter((c) => c !== debts?.[1])).map((category) => managing ? (
                      <button key={category.id} type="button" className="choice__box choice__edit" onClick={() => setCategoryForm({ category })}>
                        <CategoryIcon category={category} small />
                        <span className="choice__name"><span className="sr-only">{t('common.edit')}: </span>{categoryName(category)}</span>
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                    ) : (
                      <label key={category.id} className="choice">
                        <input type="radio" name="category" checked={category.id === chosenId || (category === debts?.[0] && Boolean(debt))} onChange={() => setCategoryId(category.id)}
                          onClick={() => (category === debts?.[0] ? debt : category.id === categoryId) && setCategoryId(null)} />
                        <span className="choice__box">
                          <CategoryIcon category={(category === debts?.[0] && debt) || category} small />
                          <span className="choice__name">{category === debts?.[0] ? t('editor.debt') : categoryName(category)}</span>
                        </span>
                      </label>
                    ))}
                    <button type="button" className="choice__box choice__add" aria-label={t('categoryPage.new')} onClick={() => setCategoryForm({})}>
                      <Plus size={16} aria-hidden="true" />
                      <span className="choice__name">{t('categoryPage.newShort')}</span>
                    </button>
                    {debts && debt && !managing && (
                      <div className="debt-pick">
                        <Segmented label={t('editor.debtKind')} value={debt.id} onChange={setCategoryId}
                          options={debts.map((category) => ({ value: category.id, label: categoryName(category), icon: <CategoryGlyph name={category.icon} color={category.color} size={16} /> }))} />
                      </div>
                    )}
                  </div>
                ) : categories.error ? (
                  <LoadError code={categories.error} onRetry={categories.reload} />
                ) : (
                  <Skeleton rows={3} />
                )}
                {ready && <Longest ref={longest} categories={usable!} />}
                {fieldError('category') && <p ref={comeIntoView} className="field__error">{fieldError('category')}</p>}
              </fieldset>
              {offered && offered.length > 0 && (
                <button type="button" className="choices__edit" aria-label={managing ? undefined : t('editor.editCategories')} onClick={() => setManaging(!managing)}>
                  {t(managing ? 'editor.doneEditing' : 'common.edit')}
                </button>
              )}
            </div>

            {LENDING && step && <DebtFields person={person} due={due} begins={step === 'begun'} personError={fieldError('person')} dueError={fieldError('due')} onPerson={setPerson} onDue={setDue} />}

            {type === 'expense' && <NeedPicker value={need} onChange={setPickedNeed} />}

            {purses.length > 1 && <WalletPicker type={type} wallets={purses} value={wallet} onChange={pickWallet} />}

            <div className="editor__pair">
              <DateField label={t('editor.date')} value={date} max={today()} min="1970-01-01" error={fieldError('date')} onChange={setDate} />
              <Field label={t('editor.note')} name="note" value={note} maxLength={LIMITS.note} placeholder={t('editor.notePlaceholder')}
                autoComplete="off" error={fieldError('note')} onChange={(event) => setNote(event.target.value)} />
            </div>
            {/* Its next days are kept only on the server. */}
            {LENDING && !existing && !draft?.repeat && !offline && <EverySelect value={every} onChange={setEvery}><option value="">{t('plans.once')}</option></EverySelect>}
            <FormError>{error && !['amount', 'category', 'date', 'note', 'person', 'due'].includes(error.field ?? '') ? errorText(error.code) : null}</FormError>
          </div>

          <div ref={room} className="editor__room" />
          <footer className="editor__foot" data-asking={confirming || undefined}>
            {/* The keys keep Cancel from turning into the submit button in the middle of its own click. */}
            {confirming ? question : (
              <Fragment key="actions">
                <Button type="submit" data-type={existing ? undefined : type} className="grow" disabled={busy !== null} busy={busy === 'save'} busyLabel={t('common.saving')}>
                  {existing ? t('common.save') : t(type === 'income' ? 'overview.addIncome' : 'overview.addExpense')}
                </Button>
              </Fragment>
            )}
          </footer>
        </form>}
      </Sheet>
      {asked && (
        <Sheet title={t(type === 'income' ? 'wallet.received' : 'wallet.paid')} dock narrow onClose={() => setAsked(null)}>
          <div className="editor__body"><WalletPicker type={type} wallets={purses} value={null} buttons={{ busy: busy !== null }} onChange={(id) => void addOften(asked, id)} /></div>
        </Sheet>
      )}
      {/* Next to the form, not inside it: one form cannot hold another. */}
      {categoryForm && (
        <CategoryEditor type={type} category={categoryForm.category} onClose={() => setCategoryForm(null)}
          onAdded={(category) => setCategoryId(category.id)}
          onDeleted={() => categoryForm.category?.id === categoryId && setCategoryId(null)} />
      )}
    </>
  );
}
