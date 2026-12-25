import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Calendar, NotebookText, Pencil } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { latestToday } from '../../shared/dates';
import { amountToInput, convert, currencyDecimals, currencyWord, groupAmountInput, parseAmount } from '../../shared/money';
import type { Transfer, TransferSide } from '../../shared/types';
import { checkTransfer, LIMITS } from '../../shared/validation';
import type { WalletId } from '../../shared/wallets';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useData } from '../lib/data';
import { today, useFormat } from '../lib/format';
import { useSession } from '../lib/session';
import { DateField } from './DateField';
import type { EditorTarget } from './TransactionEditor';
import { Amount, AmountInput, Button, Field, FormError, Sheet, TrashButton } from './ui';
import { walletName, WalletPicker } from './Wallets';

const lastDay = () => (today() > latestToday(Date.now()) ? latestToday(Date.now()) : today());

/** From where, to where, how much, and what arrives in another currency. */
function Form({ existing, start, onClose }: { existing?: Transfer; start: WalletId; onClose: () => void }) {
  const { t, locale, error: errorText } = useI18n();
  const { user } = useSession();
  const { wallets, changed, notify } = useData();
  const purses = wallets.data?.wallets ?? [];
  const [from, setFrom] = useState(existing?.from.wallet ?? start);
  const [pickedTo, setTo] = useState<WalletId | null>(existing?.to.wallet ?? null);
  const to = pickedTo && pickedTo !== from ? pickedTo : purses.find(({ id }) => id !== from)?.id ?? null;
  const source = purses.find(({ id }) => id === from);
  const target = purses.find(({ id }) => id === to);
  const currency = source?.currency ?? user!.currency;
  const into = target?.currency ?? currency;
  const exchange = into !== currency;
  const [amount, setAmount] = useState(existing ? amountToInput(existing.from.amount, currencyDecimals(existing.from.currency)) : '');
  const [date, setDate] = useState(existing?.date ?? today());
  const [note, setNote] = useState(existing?.note ?? '');
  // Until it is typed by hand, what arrives follows the rate; an old transfer keeps its own sum while nothing else is changed.
  const [typed, setTyped] = useState<string | null>(null);
  const sum = parseAmount(amount, currencyDecimals(currency));
  const untouched = existing && from === existing.from.wallet && to === existing.to.wallet && sum === existing.from.amount;
  const arrives = untouched ? existing.to.amount : sum && source && target ? convert(sum, source.rate / target.rate, 1) : null;
  const received = typed ?? (arrives ? amountToInput(arrives, currencyDecimals(into)) : '');
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [newId] = useState(() => crypto.randomUUID());
  const [rev] = useState(() => crypto.randomUUID());
  const fieldError = (field: string) => (error?.field === field ? errorText(error.code) : null);

  function pickFrom(id: WalletId) {
    // The two change places when the money should leave the wallet it was going to.
    if (id === to) setTo(from);
    setFrom(id);
    setTyped(null);
  }
  function pickTo(id: WalletId) {
    setTo(id);
    setTyped(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const checked = checkTransfer({ from, to, amount: sum, received: exchange ? parseAmount(received, currencyDecimals(into)) ?? 0 : null, date, note }, lastDay());
    if (!checked.ok) return setError({ code: checked.error, field: checked.field });
    setBusy(true);
    setError(null);
    try {
      const { transfer } = await api<{ transfer: { id: string } }>(existing ? `/transfers/${existing.id}` : '/transfers', {
        method: existing ? 'PUT' : 'POST', body: { ...checked.value, currency, receivedCurrency: into, id: existing ? undefined : newId, rev, seen: existing?.rev },
      });
      changed();
      notify(t(existing ? 'editor.updated' : 'transfer.added'), transfer.id);
      onClose();
    } catch (reason) {
      const code = errorCode(reason);
      setError({ code, field: reason instanceof ApiError ? reason.field : undefined });
      setBusy(false);
      if (['not_found', 'wallet_not_found', 'currency_changed', 'record_changed'].includes(code)) changed();
    }
  }

  // The pencil leaves the page together with the details, so the keyboard moves on to the form.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (existing) form.current?.focus({ preventScroll: true }); }, [existing]);
  return (
    <form ref={form} tabIndex={-1} className="editor" data-turned={existing ? '' : undefined} noValidate onSubmit={save}>
      <div className="editor__body">
        <AmountInput label={t('editor.amount')} currency={currency} value={amount} error={fieldError('amount')} autoFocus={!existing} onChange={setAmount} />
        <WalletPicker type="expense" name="from" label={t('transfer.from')} wallets={purses} value={from} onChange={pickFrom} />
        <WalletPicker type="income" name="to" label={t('transfer.to')} wallets={purses.filter(({ id }) => id !== from)} value={to} onChange={pickTo} />
        {exchange && (
          <Field label={t('transfer.arrives', { currency: currencyWord(into, locale) })} name="received" value={received} inputMode="decimal" autoComplete="off" placeholder="0"
            hint={t('transfer.rateHint')} error={fieldError('received')} onChange={(event) => setTyped(groupAmountInput(event.target.value, currencyDecimals(into)))} />
        )}
        <div className="editor__pair">
          <DateField label={t('editor.date')} value={date} max={today()} min="1970-01-01" error={fieldError('date')} onChange={setDate} />
          <Field label={t('editor.note')} name="note" value={note} maxLength={LIMITS.note} placeholder={t('editor.notePlaceholder')}
            autoComplete="off" error={fieldError('note')} onChange={(event) => setNote(event.target.value)} />
        </div>
        <FormError>{error && !['amount', 'received', 'date', 'note'].includes(error.field ?? '') ? errorText(error.code) : null}</FormError>
      </div>
      <footer className="editor__foot"><Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t(existing ? 'common.save' : 'transfer.add')}</Button></footer>
    </form>
  );
}

const icon = { size: 16, 'aria-hidden': true } as const;

/** Everything about one transfer, only to read. */
function Details({ transfer }: { transfer: Transfer }) {
  const { t } = useI18n();
  const { wallets } = useData();
  const format = useFormat();
  const amount = format.number(transfer.from.amount);
  const end = ({ wallet, amount, currency }: TransferSide) => (
    <>
      {wallet ? walletName(t, wallet, wallets.data?.wallets.find(({ id }) => id === wallet)?.name) : t('transfer.gone')}
      {transfer.from.currency !== transfer.to.currency && <><br /><Amount text={format.moneyIn(amount, currency)} /></>}
    </>
  );
  const parts: { name: string; value: ReactNode; icon: ReactNode; color: string; wide?: boolean }[] = [
    { name: t('transfer.from'), value: end(transfer.from), icon: <ArrowUpRight {...icon} />, color: 'coral' },
    { name: t('transfer.to'), value: end(transfer.to), icon: <ArrowDownLeft {...icon} />, color: 'green' },
    { name: t('editor.date'), value: format.day(transfer.date), icon: <Calendar {...icon} viewBox="0 -.8 24 24" />, color: 'sky', wide: true },
  ];
  if (transfer.note) parts.push({ name: t('editor.note'), value: transfer.note, icon: <NotebookText {...icon} />, color: 'pink', wide: true });
  return (
    <div className="details">
      <span className="details__icon" data-color="blue"><span className="tile" aria-hidden="true"><ArrowLeftRight size={24} /></span></span>
      <p className="details__amount" style={{ '--length': amount.length } as object}><Amount text={amount} /> <span>{format.unitOf(transfer.from.currency)}</span></p>
      <dl className="parts">
        {parts.map(({ name, value, icon, color, wide }) => <div key={name} data-color={color} data-wide={wide}><dt>{icon}{name}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
  );
}

/** A new transfer, or a saved one: that opens to be read, and the pencil turns the window into the form. */
export function TransferEditor({ target, onClose }: { target: NonNullable<EditorTarget['transfer']>; onClose: () => void }) {
  const { t } = useI18n();
  if ('id' in target) return <Saved transfer={target} onClose={onClose} />;
  return <Sheet title={t('transfer.new')} onClose={onClose}><Form start={target.from} onClose={onClose} /></Sheet>;
}

function Saved({ transfer, onClose }: { transfer: Transfer; onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { changed, notify } = useData();
  const [reading, setReading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const ask = useRef<HTMLDivElement>(null);
  useEffect(() => { if (confirming) ask.current?.querySelector('button')?.focus({ preventScroll: true }); }, [confirming]);

  async function remove() {
    setDeleting(true);
    setFailed(null);
    try {
      await api(`/transfers/${transfer.id}`, { method: 'DELETE' });
      changed();
      notify(t('transfer.deleted'));
      onClose();
    } catch (reason) {
      setFailed(errorCode(reason));
      setDeleting(false);
      if (errorCode(reason) === 'not_found') changed();
    }
  }

  return (
    <Sheet title={t(reading ? 'transfer.title' : 'transfer.edit')} onClose={onClose} action={reading && !confirming && <>
      <TrashButton label={t('common.delete')} onClick={() => setConfirming(true)} />
      {/* Without one of its cards there is nothing to change it to. */}
      {transfer.from.wallet && transfer.to.wallet && (
        <button type="button" className="round-btn" aria-label={t('common.edit')} onClick={() => setReading(false)}><Pencil size={20} aria-hidden="true" /></button>
      )}
    </>}>
      {reading ? <>
        <Details transfer={transfer} />
        <div ref={ask} className="ask" data-open={confirming || undefined}>
          <footer className="editor__foot">
            <FormError>{failed && errorText(failed)}</FormError>
            <p className="editor__confirm">{t('transfer.confirmDelete')}</p>
            <Button variant="line" onClick={() => setConfirming(false)}>{t('common.cancel')}</Button>
            <Button variant="danger" busy={deleting} busyLabel={t('common.deleting')} onClick={remove}>{t('common.delete')}</Button>
          </footer>
        </div>
      </> : <Form existing={transfer} start={transfer.from.wallet ?? 'cash'} onClose={onClose} />}
    </Sheet>
  );
}
