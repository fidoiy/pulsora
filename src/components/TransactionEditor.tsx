import { ArrowDownLeft, ArrowUpRight, Pencil, Plus } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { latestToday } from '../../shared/dates';
import { amountToInput, commaToPoint, currencyDecimals, currencyWord, groupAmountInput, parseAmount } from '../../shared/money';
import type { Category, Transaction, TransactionType } from '../../shared/types';
import { checkTransaction, LIMITS } from '../../shared/validation';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useData } from '../lib/data';
import { today, useFormat } from '../lib/format';
import { useSession } from '../lib/session';
import { CategoryEditor } from './CategoryEditor';
import { DateField } from './DateField';
import { CategoryIcon } from './icons';
import { Amount, Button, Field, FormError, LoadError, Segmented, Sheet, Skeleton } from './ui';

export interface EditorTarget {
  type: TransactionType;
  transaction?: Transaction;
  /** What part of its month the record is, as text */
  share?: string;
}

/** Everything about one record, only to read. */
function Details({ record, share }: { record: Transaction; share?: string }) {
  const { t, categoryName } = useI18n();
  const { categoryById } = useData();
  const format = useFormat();
  const category = record.categoryId ? categoryById.get(record.categoryId) : undefined;
  const amount = (record.type === 'income' ? '+' : '−') + format.number(record.amount);
  const facts = [
    [t('editor.category'), category ? categoryName(category) : t('common.uncategorized')],
    [t('editor.date'), format.longDate(record.date)],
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
  const { categories, changed, notify } = useData();
  const existing = target.transaction;
  const currency = existing?.currency ?? user!.currency;
  const decimals = currencyDecimals(currency);

  const [type, setType] = useState<TransactionType>(existing?.type ?? target.type);
  const [amount, setAmount] = useState(existing ? amountToInput(existing.amount, decimals) : '');
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [date, setDate] = useState(existing?.date ?? today());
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
  const fieldError = (field: string) => (error?.field === field ? errorText(error.code) : null);

  const changeType = (next: TransactionType) => {
    setType(next);
    setCategoryId(null);
  };

  async function run(kind: 'save' | 'delete', action: () => Promise<{ transaction?: Transaction } | null | undefined | void>, message: string) {
    setBusy(kind);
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
      if (['not_found', 'invalid_category', 'currency_changed'].includes(errorCode(reason))) changed();
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const checked = checkTransaction(
      { type, amount: parseAmount(amount, decimals), categoryId: chosenId, date, note },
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

            <div className="amount">
              <label htmlFor="amount" className="sr-only">{t('editor.amount')}</label>
              <div className="amount__line" style={{ '--length': Math.max(amount.length, 7) } as object}>
                <input
                  id="amount"
                  name="amount"
                  autoFocus={!existing}
                  autoComplete="off"
                  inputMode={decimals ? 'decimal' : 'numeric'}
                  placeholder="0"
                  value={amount}
                  aria-invalid={amountError ? true : undefined}
                  aria-describedby={amountError ? 'amount-error' : undefined}
                  onChange={(event) => {
                    const { selectionStart } = event.target;
                    const value = decimals ? commaToPoint(event.target.value, selectionStart ?? 0, amount) : event.target.value;
                    const next = groupAmountInput(value, decimals);
                    // Keep the caret after the same digit while the separators move around it.
                    const digits = value.slice(0, selectionStart ?? value.length).replace(/[^\d.]/g, '').length;
                    setAmount(next);
                    const input = event.target;
                    requestAnimationFrame(() => {
                      let position = 0;
                      for (let seen = 0; position < next.length && seen < digits; position++) if (next[position] !== ',') seen++;
                      input.setSelectionRange(position, position);
                    });
                  }}
                />
                <span aria-hidden="true">{currencyWord(currency)}</span>
              </div>
              {amountError && <p id="amount-error" className="field__error">{amountError}</p>}
            </div>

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
