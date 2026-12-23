import { Fragment, useMemo, useState, type FormEvent } from 'react';
import { latestToday } from '../../shared/dates';
import { amountToInput, currencyDecimals, groupAmountInput, parseAmount } from '../../shared/money';
import type { Transaction, TransactionType } from '../../shared/types';
import { checkTransaction, LIMITS } from '../../shared/validation';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useData } from '../lib/data';
import { today } from '../lib/format';
import { useSession } from '../lib/session';
import { DateField } from './DateField';
import { CategoryIcon } from './icons';
import { Button, Field, FormError, LoadError, Segmented, Sheet, Skeleton } from './ui';

export interface EditorTarget {
  type: TransactionType;
  transaction?: Transaction;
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
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);

  const options = useMemo(() => categories.data?.categories.filter((c) => c.type === type), [categories.data, type]);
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
      // Deleted elsewhere: refresh what is behind the form.
      if (errorCode(reason) === 'not_found' || errorCode(reason) === 'invalid_category') changed();
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const checked = checkTransaction(
      { type, amount: parseAmount(amount, decimals), categoryId, date, note },
      today() > latestToday(Date.now()) ? latestToday(Date.now()) : today(),
    );
    if (!checked.ok) return setError({ code: checked.error, field: checked.field });
    void run(
      'save',
      () => api(existing ? `/transactions/${existing.id}` : '/transactions', { method: existing ? 'PUT' : 'POST', body: checked.value }),
      t(existing ? 'editor.updated' : type === 'income' ? 'editor.addedIncome' : 'editor.addedExpense'),
    );
  }

  const title = existing
    ? t(type === 'income' ? 'editor.editIncome' : 'editor.editExpense')
    : t(type === 'income' ? 'editor.newIncome' : 'editor.newExpense');
  const amountError = fieldError('amount');

  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={save} noValidate className="editor">
        <div className="editor__body">
          <Segmented
            label={t('editor.type')}
            value={type}
            onChange={changeType}
            options={[{ value: 'expense', label: t('common.expense') }, { value: 'income', label: t('common.income') }]}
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
                  const { value, selectionStart } = event.target;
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
              <span aria-hidden="true">{currency}</span>
            </div>
            {amountError && <p id="amount-error" className="field__error">{amountError}</p>}
          </div>

          <fieldset className="choices">
            <legend>{t('editor.category')}</legend>
            {options ? (
              <div className="choices__grid">
                {options.map((category) => (
                  <label key={category.id} className="choice">
                    <input type="radio" name="category" checked={category.id === categoryId} onChange={() => setCategoryId(category.id)} />
                    <span className="choice__box">
                      <CategoryIcon category={category} small />
                      <span className="choice__name">{categoryName(category)}</span>
                    </span>
                  </label>
                ))}
                <label className="choice">
                  <input type="radio" name="category" checked={categoryId === null} onChange={() => setCategoryId(null)} />
                  <span className="choice__box">
                    <CategoryIcon small />
                    <span className="choice__name">{t('common.uncategorized')}</span>
                  </span>
                </label>
              </div>
            ) : categories.error ? (
              <LoadError code={categories.error} onRetry={categories.reload} />
            ) : (
              <Skeleton rows={3} />
            )}
            {fieldError('category') && <p className="field__error">{fieldError('category')}</p>}
          </fieldset>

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
      </form>
    </Sheet>
  );
}
