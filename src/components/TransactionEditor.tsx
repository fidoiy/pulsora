import { ArrowDownLeft, ArrowUpRight, Pencil, Plus } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { latestToday } from '../../shared/dates';
import type { Need } from '../../shared/categories';
import { amountToInput, convert, currencyDecimals, currencyWord, parseAmount } from '../../shared/money';
import type { Category, Transaction, TransactionType } from '../../shared/types';
import { checkTransaction, LIMITS } from '../../shared/validation';
import type { WalletId } from '../../shared/wallets';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useData } from '../lib/data';
import { today, useFormat } from '../lib/format';
import { useSession } from '../lib/session';
import { CategoryEditor } from './CategoryEditor';
import { DateField } from './DateField';
import { CategoryIcon } from './icons';
import { NeedPicker } from './NeedPicker';
import { Amount, AmountInput, Button, Field, FormError, LoadError, Segmented, Sheet, Skeleton } from './ui';
import { walletName, WalletPicker } from './Wallets';

export interface EditorTarget {
  type: TransactionType;
  transaction?: Transaction;
  /** What part of its month the record is, as text */
  share?: string;
}

/** Everything about one record, only to read. */
function Details({ record, share }: { record: Transaction; share?: string }) {
  const { t, categoryName } = useI18n();
  const { categoryById, wallets } = useData();
  const format = useFormat();
  const category = record.categoryId ? categoryById.get(record.categoryId) : undefined;
  const amount = (record.type === 'income' ? '+' : '−') + format.number(record.amount);
  const purse = wallets.data?.wallets.find((one) => one.id === record.wallet);
  const need = record.type === 'expense' ? record.need ?? category?.need : null;
  const facts = [
    [t('editor.category'), category ? categoryName(category) : t('common.uncategorized')],
    [t('editor.date'), format.longDate(record.date)],
    // Says nothing new to someone who has only cash.
    (record.wallet !== 'cash' || (wallets.data?.wallets.length ?? 0) > 1) && [t(record.type === 'income' ? 'wallet.received' : 'wallet.paid'), walletName(t, record.wallet, purse?.name)],
    purse && purse.currency !== record.currency && record.walletAmount !== null && [t('wallet.onCard'), format.moneyIn(record.walletAmount, purse.currency)],
    need && [t('needs.short'), t(`needs.${need}`)],
    share && [t('editor.share'), share],
    record.note && [t('editor.note'), record.note],
  ].filter((fact) => Array.isArray(fact));
  return (
    <div className="details">
      <span className="details__icon" data-color={category?.color ?? 'slate'}><CategoryIcon category={category} /></span>
      <p className="details__amount" data-type={record.type} style={{ '--length': amount.length } as object}><Amount text={amount} /> <span>{currencyWord(record.currency)}</span></p>
      <dl>
        {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
  );
}

export function TransactionEditor({ target, onClose }: { target: EditorTarget; onClose: () => void }) {
  const { t, error: errorText, categoryName } = useI18n();
  const { user } = useSession();
  const { categories, wallets, changed, notify } = useData();
  const existing = target.transaction;

  const [type, setType] = useState<TransactionType>(existing?.type ?? target.type);
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [date, setDate] = useState(existing?.date ?? today());
  const [picked, setPicked] = useState<WalletId | null>(existing?.wallet ?? null);
  // A new record goes where the latest one went.
  const purses = wallets.data?.wallets ?? [];
  const wallet = picked ?? purses.reduce<{ id: WalletId; usedAt: number }>((last, one) => (one.usedAt > last.usedAt ? one : last), { id: 'cash', usedAt: 0 }).id;
  const purse = purses.find(({ id }) => id === wallet);
  // Money is typed in the currency of the card it comes from.
  const currency = purse?.currency ?? existing?.currency ?? user!.currency;
  const decimals = currencyDecimals(currency);
  const [amount, setAmount] = useState(() => (existing ? amountToInput(currency === existing.currency ? existing.amount : existing.walletAmount ?? existing.amount, decimals) : ''));
  function pickWallet(id: WalletId) {
    setPicked(id);
    const next = purses.find((one) => one.id === id);
    const sum = parseAmount(amount, decimals);
    // A saved record keeps its worth when it moves to a card in another currency; a new one keeps the number just typed.
    if (existing && sum && purse && next && next.currency !== purse.currency) setAmount(amountToInput(convert(sum, purse.rate / next.rate, 1), currencyDecimals(next.currency)));
  }
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  // A record opens to be read; the pencil turns the same window into the form.
  const [reading, setReading] = useState(Boolean(existing));
  const form = useRef<HTMLFormElement>(null);
  // The same for every try, so a try whose answer was lost never leaves a second record.
  const [newId] = useState(() => crypto.randomUUID());
  // The pencil leaves the page together with the details, so the keyboard moves on to the form.
  useEffect(() => {
    if (existing && !reading) form.current?.focus({ preventScroll: true });
  }, [existing, reading]);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);
  // While managing, a press on a category opens it for changes instead of picking it.
  const [managing, setManaging] = useState(false);
  const [categoryForm, setCategoryForm] = useState<{ category?: Category } | null>(null);

  const options = useMemo(() => categories.data?.categories.filter((c) => c.type === type), [categories.data, type]);
  // Nothing picked means "Other", so it is not offered itself, unless it was given a name of its own. An old record without a category stays as it is until one is picked.
  const other = options?.find((c) => c.slug === (type === 'income' ? 'otherIncome' : 'otherExpense'));
  const offered = options?.filter((c) => c !== other || c.name);
  // The categories of the other type hold their place unseen, so switching the type never changes the height of the window.
  const unseen = categories.data?.categories.filter((c) => c.type !== type && (c.name || !c.slug?.startsWith('other')));
  const chosenId = categoryId ?? (existing && existing.type === type ? null : other?.id ?? null);
  // An expense is as needed as its category, until its owner says otherwise.
  const [pickedNeed, setPickedNeed] = useState<Need | null>(existing?.need ?? null);
  const need = pickedNeed ?? options?.find((c) => c.id === chosenId)?.need ?? null;
  const fieldError = (field: string) => (error?.field === field ? errorText(error.code) : null);

  const changeType = (next: TransactionType) => {
    setType(next);
    setCategoryId(null);
  };

  async function run(id: 'save' | 'delete', action: () => Promise<{ transaction?: Transaction } | null | undefined | void>, message: string) {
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
      if (['not_found', 'invalid_category', 'wallet_not_found', 'currency_changed'].includes(errorCode(reason))) changed();
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const checked = checkTransaction(
      { type, amount: parseAmount(amount, decimals), categoryId: chosenId, date, note, wallet, need: pickedNeed },
      today() > latestToday(Date.now()) ? latestToday(Date.now()) : today(),
    );
    if (!checked.ok) return setError({ code: checked.error, field: checked.field });
    void run(
      'save',
      () => api(existing ? `/transactions/${existing.id}` : '/transactions', { method: existing ? 'PUT' : 'POST', body: { ...checked.value, currency, id: existing ? undefined : newId } }),
      t(existing ? 'editor.updated' : type === 'income' ? 'editor.addedIncome' : 'editor.addedExpense'),
    );
  }

  const title = existing && reading ? t(existing.type === 'income' ? 'common.income' : 'common.expense') : existing
    ? t(type === 'income' ? 'editor.editIncome' : 'editor.editExpense')
    : t(type === 'income' ? 'editor.newIncome' : 'editor.newExpense');
  const amountError = fieldError('amount');

  return (
    <>
      <Sheet title={title} onClose={onClose} action={reading && (
        <button type="button" className="round-btn" aria-label={t('common.edit')} onClick={() => setReading(false)}>
          <Pencil size={17} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}>
        {existing && reading ? <Details record={existing} share={target.share} /> : <form ref={form} tabIndex={-1} onSubmit={save} noValidate className="editor" data-turned={existing ? '' : undefined}>
          <div className="editor__body">
            <Segmented
              label={t('editor.type')}
              value={type}
              onChange={changeType}
              options={[
                { value: 'income', label: t('common.income'), icon: <ArrowDownLeft className="stat__icon" data-tone="income" size={16} strokeWidth={2} aria-hidden="true" /> },
                { value: 'expense', label: t('common.expense'), icon: <ArrowUpRight className="stat__icon" data-tone="expense" size={16} strokeWidth={2} aria-hidden="true" /> },
              ]}
            />

            <AmountInput label={t('editor.amount')} currency={currency} value={amount} error={amountError} autoFocus={!existing} onChange={setAmount} />

            <div className="category-field">
              <fieldset className="choices">
                <legend>{t('editor.category')}</legend>
                {offered ? (
                  <div className="choices__stage">
                    <div className="choices__grid">
                      {offered.map((category) => managing ? (
                        <button key={category.id} type="button" className="choice__box choice__edit" onClick={() => setCategoryForm({ category })}>
                          <CategoryIcon category={category} small />
                          <span className="choice__name"><span className="sr-only">{t('common.edit')}: </span>{categoryName(category)}</span>
                          <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      ) : (
                        <label key={category.id} className="choice">
                          <input type="radio" name="category" checked={category.id === chosenId} onChange={() => setCategoryId(category.id)}
                            onClick={() => category.id === categoryId && setCategoryId(null)} />
                          <span className="choice__box">
                            <CategoryIcon category={category} small />
                            <span className="choice__name">{categoryName(category)}</span>
                          </span>
                        </label>
                      ))}
                      <button type="button" className="choice__box choice__add" onClick={() => setCategoryForm({})}>
                        <Plus size={16} strokeWidth={2} aria-hidden="true" />
                        <span className="choice__name">{t('categoryPage.new')}</span>
                      </button>
                    </div>
                    <div className="choices__grid" data-unseen aria-hidden="true">
                      {unseen?.map((category) => (
                        <span key={category.id} className="choice__box"><CategoryIcon category={category} small /><span className="choice__name">{categoryName(category)}</span></span>
                      ))}
                      <span className="choice__box choice__add"><Plus size={16} strokeWidth={2} /><span className="choice__name">{t('categoryPage.new')}</span></span>
                    </div>
                  </div>
                ) : categories.error ? (
                  <LoadError code={categories.error} onRetry={categories.reload} />
                ) : (
                  <Skeleton rows={3} />
                )}
                {fieldError('category') && <p className="field__error">{fieldError('category')}</p>}
              </fieldset>
              {offered && offered.length > 0 && (
                <button type="button" className="choices__edit" aria-label={managing ? undefined : t('editor.editCategories')} onClick={() => setManaging(!managing)}>
                  {t(managing ? 'editor.doneEditing' : 'common.edit')}
                </button>
              )}
            </div>

            {/* Income has none; its place stays, so the window keeps its height. */}
            <NeedPicker value={need} hidden={type === 'income'} onChange={setPickedNeed} />

            {purses.length > 1 && <WalletPicker label={t(type === 'income' ? 'wallet.received' : 'wallet.paid')} wallets={purses} value={wallet} onChange={pickWallet} />}

            <div className="editor__pair">
              <DateField label={t('editor.date')} value={date} max={today()} min="1970-01-01" error={fieldError('date')} onChange={setDate} />
              <Field label={t('editor.note')} name="note" value={note} maxLength={LIMITS.note} placeholder={t('editor.notePlaceholder')}
                autoComplete="off" error={fieldError('note')} onChange={(event) => setNote(event.target.value)} />
            </div>
            <FormError>{error && !['amount', 'category', 'date', 'note'].includes(error.field ?? '') ? errorText(error.code) : null}</FormError>
          </div>

          <footer className="editor__foot">
            {/* The keys keep Cancel from turning into the submit button in the middle of its own click. */}
            {confirming ? (
              <Fragment key="confirm">
                <p className="editor__confirm">{t('editor.confirmDelete')}</p>
                <Button variant="line" autoFocus onClick={() => setConfirming(false)}>{t('common.cancel')}</Button>
                <Button variant="danger" busy={busy === 'delete'} busyLabel={t('common.deleting')}
                  onClick={() => run('delete', () => api(`/transactions/${existing!.id}`, { method: 'DELETE' }), t('editor.deleted'))}>
                  {t('common.delete')}
                </Button>
              </Fragment>
            ) : (
              <Fragment key="actions">
                {existing && <Button variant="line" disabled={busy !== null} onClick={() => setConfirming(true)}>{t('common.delete')}</Button>}
                <Button type="submit" className="grow" busy={busy === 'save'} busyLabel={t('common.saving')}>
                  {existing ? t('common.save') : t(type === 'income' ? 'overview.addIncome' : 'overview.addExpense')}
                </Button>
              </Fragment>
            )}
          </footer>
        </form>}
      </Sheet>
      {/* Next to the form, not inside it: one form cannot hold another. */}
      {categoryForm && (
        <CategoryEditor type={type} category={categoryForm.category} onClose={() => setCategoryForm(null)}
          onAdded={(category) => setCategoryId(category.id)}
          onDeleted={() => categoryForm.category?.id === categoryId && setCategoryId(null)} />
      )}
    </>
  );
}
