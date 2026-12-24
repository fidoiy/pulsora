import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, PencilLine, Plus, TriangleAlert } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { amountToInput, conversionFactor, convert, CURRENCIES, currencyDecimals, MAX_AMOUNT, parseAmount } from '../../shared/money';
import type { Rates, TransactionType, Wallet } from '../../shared/types';
import { LIMITS } from '../../shared/validation';
import { kindOf, nextId, numberOf, spreadDifference, WALLETS, type WalletId, type WalletKind } from '../../shared/wallets';
import humo from '../assets/humo.png';
import { useI18n, type Translate } from '../i18n';
import { currencyName } from '../i18n/intl';
import { api, ApiError, errorCode } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { today, useFormat } from '../lib/format';
import { Banknote } from './Banknote';
import { Cover, Fold } from './Cover';
import { CurrencySign } from './CurrencySign';
import { DateField } from './DateField';
import { useEditor } from './Layout';
import { Amount, AmountInput, Button, Field, FormError, Sheet, TrashButton } from './ui';

const VisaMark = () => (
  <svg className="wallet__mark wallet__visa" viewBox="0 0 1000 324.68" fill="#fff" aria-hidden="true"><path d="m651.19.5c-70.93,0-134.32,36.77-134.32,104.69,0,77.9,112.42,83.28,112.42,122.42,0,16.48-18.88,31.23-51.14,31.23-45.77,0-79.98-20.61-79.98-20.61l-14.64,68.55s39.41,17.41,91.73,17.41c77.55,0,138.58-38.57,138.58-107.66,0-82.32-112.89-87.54-112.89-123.86,0-12.91,15.5-27.05,47.66-27.05,36.29,0,65.89,14.99,65.89,14.99l14.33-66.2S696.61.5,651.18.5h0ZM2.22,5.5L.5,15.49s29.84,5.46,56.72,16.36c34.61,12.49,37.07,19.77,42.9,42.35l63.51,244.83h85.14L379.93,5.5h-84.94l-84.28,213.17-34.39-180.7c-3.15-20.68-19.13-32.48-38.68-32.48,0,0-135.41,0-135.41,0Zm411.87,0l-66.63,313.53h81L494.85,5.5h-80.76Zm451.76,0c-19.53,0-29.88,10.46-37.47,28.73l-118.67,284.8h84.94l16.43-47.47h103.48l9.99,47.47h74.95L934.12,5.5h-68.27Zm11.05,84.71l25.18,117.65h-67.45l42.28-117.65h0Z" /></svg>
);

/** The marks belong to their owners and are drawn as they are: HUMO from humocard.uz, UZCARD from uzcard.uz, Uzum from uzumbank.uz, Visa from Wikimedia Commons. */
function Mark({ kind }: { kind: WalletKind }) {
  switch (kind) {
    case 'humo':
      return <img className="wallet__mark" src={humo} width="190" height="49" alt="" draggable={false} />;
    case 'uzcard':
      return (
        <svg className="wallet__mark" viewBox="5 4 147 169" aria-hidden="true">
          <path fill="#fff" d="M10.6 4.9h40a5 5 0 0 1 5 5V104a22.8 22.8 0 0 0 45.6 0V9.9a5 5 0 0 1 5-5H112a39.2 39.2 0 0 0 39.2 39.2v55.1a72.8 72.8 0 0 1-145.6 0V9.9a5 5 0 0 1 5-5z" />
          <path fill="#f5821f" d="M121.8 4.9h24.4a5 5 0 0 1 5 5v24.4a29.4 29.4 0 0 1-29.4-29.4z" />
        </svg>
      );
    case 'visa':
      return <VisaMark />;
    case 'uzum':
      return <svg className="wallet__mark" viewBox="220 28 252 51" fill="#fff" aria-hidden="true"><path d="M255.282 54.7536C255.282 62.3915 251.056 65.9128 244.815 65.9128C238.574 65.9128 234.398 62.4411 234.398 54.7536V29.5586H220.823V55.2496C220.823 71.9884 234.495 78.5599 244.84 78.5599C255.209 78.5599 268.832 71.9884 268.832 55.2496V29.5586H255.257L255.282 54.7536ZM322.913 41.2634V29.5586H278.838V41.2634H304.919L277.77 65.9624V77.6672H324.54V65.9624H295.813L322.913 41.2634ZM368.811 54.7536C368.811 62.3915 364.585 65.9128 358.296 65.9128C352.006 65.9128 347.926 62.4411 347.926 54.7536V29.5586H334.352V55.2496C334.352 71.9884 348.072 78.5599 358.368 78.5599C368.665 78.5599 382.41 71.9884 382.41 55.2496V29.5586H368.835L368.811 54.7536ZM450.331 28.6426C441.735 28.6426 435.251 32.2135 432.046 37.6443C428.767 32.2135 421.676 28.6426 414.294 28.6426C399.796 28.6426 392.244 38.0659 392.244 49.7211V77.6687H405.819V51.705C405.819 46.1253 408.684 41.2401 415.265 41.2401C416.601 41.1657 417.961 41.3641 419.199 41.86C420.462 42.356 421.603 43.1 422.551 44.0671C423.498 45.0342 424.226 46.1997 424.712 47.4893C425.173 48.7788 425.392 50.1427 425.295 51.5066V77.6935H438.869V51.4818C438.869 45.9022 442.099 41.1905 448.607 41.1905C455.115 41.1905 458.248 46.1006 458.248 51.6554V77.6191H471.823V49.7459C471.823 38.0907 464.829 28.6674 450.234 28.6674L450.331 28.6426Z" /></svg>;
    case 'mastercard':
      return (
        <svg className="wallet__mark" viewBox="0 0 38 24" aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#eb001b" /><circle cx="26" cy="12" r="12" fill="#f79e1b" />
          <path fill="#ff5f00" d="M19 2.25a12 12 0 0 1 0 19.5 12 12 0 0 1 0-19.5z" />
        </svg>
      );
    default:
      return null;
  }
}

/** A quiet figure of each brand behind the sum: the wing of Humo, the corner of Uzcard, the band of Visa, the large letter of Uzum, the circles of Mastercard. */
const FIGURES: Partial<Record<WalletKind, string>> = {
  humo: 'M118 100C140 74 148 38 141 0h13c9 40-3 76-36 100zM128 100c22-17 34-42 36-68 8 30-6 57-36 68zM140 100c12-7 21-17 25-28 1 14-8 25-25 28z',
  uzcard: 'M96 0h64v64A64 64 0 0 1 96 0z',
  visa: 'M98 100 140 0h34v100z',
  uzum: 'M70-20v52a42 42 0 0 0 84 0v-52h-24v50a18 18 0 0 1-36 0v-50z',
  mastercard: 'M112 12a38 38 0 1 0 .1 0zM150 12a38 38 0 1 0 .1 0z',
};

const Figure = ({ kind }: { kind: WalletKind }) => kind === 'cash' ? <Banknote className="wallet__note" /> : FIGURES[kind] && (
  <svg className="wallet__figure" viewBox="0 0 160 100" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><path d={FIGURES[kind]} /></svg>
);

/** A small card with only its mark, for lists. */
export const WalletBadge = ({ kind }: { kind: WalletKind }) => <span className="wallet-badge" data-wallet={kind}>{kind === 'cash' ? <Banknote small className="wallet__note" /> : <Mark kind={kind} />}</span>;

/** Whether this browser shows pictures in the list of a select. The others show only text. */
const DRAWS_OPTIONS = CSS.supports('appearance', 'base-select');

export type WalletTarget = 'total' | 'new' | WalletId;

/** The name the person gave, or "Humo" and "Humo 2" */
export const walletName = (t: Translate, id: WalletId, name?: string) => name || t(`wallet.${kindOf(id)}`) + (numberOf(id) > 1 ? ` ${numberOf(id)}` : '');

/** From one card to the next. In two rows the second card may be right under the first. */
function stepOf(list: HTMLElement) {
  const [first, ...others] = [...list.children] as HTMLElement[];
  const next = others.find((one) => one.offsetLeft > first!.offsetLeft);
  return next ? next.offsetLeft - first!.offsetLeft : 0;
}

/** Lets a mouse move the row of cards: it drags the row, or presses an arrow. Fingers and trackpads scroll it by themselves. */
export function useRow(count: number) {
  const row = useRef<HTMLUListElement>(null);
  const [room, setRoom] = useState({ back: false, on: false });
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    const list = row.current!;
    const look = () => {
      const back = list.scrollLeft > 2;
      const on = list.scrollWidth - list.clientWidth - list.scrollLeft > 2;
      // Between two cards the edges fade, so nothing is cut off sharply; on a whole card they are clear.
      const step = stepOf(list);
      const past = step ? list.scrollLeft % step : 0;
      const off = Math.min(past, step - past);
      list.style.setProperty('--fade', `${on || back ? (off < 2 ? 0 : Math.min(off, 28)) : 0}px`);
      setRoom((old) => (old.back === back && old.on === on ? old : { back, on }));
    };
    look();
    const size = new ResizeObserver(look);
    size.observe(list);
    list.addEventListener('scroll', look, { passive: true });
    list.addEventListener('wheel', stop, { passive: true });
    return () => { size.disconnect(); list.removeEventListener('scroll', look); list.removeEventListener('wheel', stop); stop(); };
  }, [count]);

  function stop() {
    cancelAnimationFrame(frame.current);
    if (row.current) delete row.current.dataset.moving;
  }

  /** Slides to a whole card. */
  function slide(find: (at: number) => number) {
    const list = row.current!;
    const step = stepOf(list);
    if (!step) return;
    // Snapping would jump there before the slide is over.
    list.dataset.moving = '';
    cancelAnimationFrame(frame.current);
    const from = list.scrollLeft;
    const way = Math.min(Math.max(find(from / step) * step, 0), list.scrollWidth - list.clientWidth) - from;
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 450;
    const began = performance.now();
    const move = (now: number) => {
      const part = Math.min(Math.max((now - began) / time, 0), 1);
      list.scrollLeft = from + way * (1 - (1 - part) ** 4);
      if (part < 1) frame.current = requestAnimationFrame(move);
      else delete list.dataset.moving;
    };
    frame.current = requestAnimationFrame(move);
  }

  function release() {
    const from = drag.current;
    if (!from?.moved) return void (drag.current = null);
    const on = row.current!.scrollLeft > from.left;
    slide((at) => (on ? Math.ceil(at - .15) : Math.floor(at + .15)));
    // The click that ends the drag comes right after this and must not open a card.
    setTimeout(() => { drag.current = null; });
  }

  // Only for a mouse: with the keyboard the row follows the focus.
  const arrows = <>
    <button type="button" className="row-arrow" data-side="back" data-shown={room.back || undefined} tabIndex={-1} aria-hidden="true" onClick={() => slide((at) => Math.ceil(at - .1) - 1)}><ChevronLeft size={20} /></button>
    <button type="button" className="row-arrow" data-side="on" data-shown={room.on || undefined} tabIndex={-1} aria-hidden="true" onClick={() => slide((at) => Math.floor(at + .1) + 1)}><ChevronRight size={20} /></button>
  </>;
  return {
    arrows,
    props: {
      ref: row,
      onPointerDown: (event: PointerEvent) => {
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        stop();
        drag.current = { x: event.clientX, left: row.current!.scrollLeft, moved: false };
      },
      onPointerMove: (event: PointerEvent) => {
        const from = drag.current;
        const list = row.current!;
        if (!from || list.scrollWidth - list.clientWidth <= 2) return;
        if (!(event.buttons & 1)) return release();
        if (!from.moved && Math.abs(event.clientX - from.x) < 6) return;
        if (!from.moved) {
          from.moved = true;
          list.dataset.moving = '';
          list.setPointerCapture(event.pointerId);
        }
        list.scrollLeft = from.left - (event.clientX - from.x);
      },
      onPointerUp: release,
      onPointerCancel: release,
      onClickCapture: (event: MouseEvent) => { if (drag.current?.moved) event.stopPropagation(); },
    },
  };
}

/** Cash and the cards of the person, each with its sum. A press on one opens it for changes. */
export function WalletRow({ wallets, hidden, onOpen }: { wallets: Wallet[]; hidden: boolean; onOpen: (target: WalletTarget) => void }) {
  const { t } = useI18n();
  const format = useFormat();
  const { arrows, props } = useRow(wallets.length);
  /** Short enough for a card: exact, or "1.2B" when it is very long */
  const text = (amount: number) => {
    const exact = format.number(amount);
    return exact.length > 14 ? format.compact(amount) : exact;
  };
  return (
    <section className="wallets" aria-label={t('wallet.title')}>
      <ul {...props}>
        {wallets.map(({ id, kind, name, own, currency, date }) => {
          const sign = CURRENCIES[currency]?.sign ?? '';
          const word = sign ? '' : format.unitOf(currency);
          return <li key={id}>
            <button type="button" className="wallet" data-wallet={kind} style={{ '--length': text(own).length + sign.length + word.length * 1.3 } as object} onClick={() => onOpen(id)}>
              <Figure kind={kind} />
              <span className="wallet__name"><Mark kind={kind} /><span className={kind === 'cash' ? undefined : 'sr-only'}>{t(`wallet.${kind}`)}</span>{kind === 'uzum' && <VisaMark />}</span>
              {(name || numberOf(id) > 1 || date) && (
                <span className="wallet__own">
                  {(name || numberOf(id) > 1) && <span>{walletName(t, id, name)}</span>}
                  {date && <time dateTime={date}><span className="sr-only">{t('wallet.lastReceived')} </span>{format.dayBrief(date)}</time>}
                </span>
              )}
              <strong><Cover hidden={hidden}>{own < 0 && '−'}{sign}<Amount count={`wallet-${id}`} text={text(Math.abs(own))} />{word && `\u00a0${word}`}</Cover></strong>
            </button>
          </li>;
        })}
        <li>
          <button type="button" className="wallet wallet--new" onClick={() => onOpen('new')}>
            <Plus size={20} aria-hidden="true" />{t('wallet.add')}
          </button>
        </li>
      </ul>
      {arrows}
    </section>
  );
}

/** One of the wallets, picked with a press. */
export function WalletPicker({ type, wallets, value, label, name: group = 'wallet', onChange }: {
  type: TransactionType; wallets: Wallet[]; value: WalletId | null; label?: string; name?: string; onChange: (id: WalletId) => void;
}) {
  const { t } = useI18n();
  const format = useFormat();
  /** A tile is small: from a million on, whole units are enough, and a sum is never cut off, because a cut one looks like another sum. */
  const text = (amount: number, currency: string) => {
    const whole = format.moneyIn(Math.abs(amount) < 1e8 ? amount : Math.round(amount / 100) * 100, currency);
    const large = whole.length > 14 ? format.large(amount) : null;
    return large ? `${amount < 0 ? '−' : ''}${large.number}\u00a0${large.word}` : whole;
  };
  return (
    <fieldset className="choices wallet-picker" data-type={type}>
      <legend>{label ?? t(type === 'income' ? 'wallet.received' : 'wallet.paid')}</legend>
      <div>
        {wallets.map(({ id, kind, name, own, currency }) => (
          <label key={id} className="choice">
            <input type="radio" name={group} value={id} checked={id === value} onChange={() => onChange(id)} />
            <span className="choice__box"><WalletBadge kind={kind} /><span className="wallet-picker__name">{walletName(t, id, name)}</span><small data-long={text(own, currency).length > 13 || undefined}><Amount text={text(own, currency)} /></small></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Sets the total, edits one wallet, or adds a card. Every change of a sum that is already there is shown once more, the old and the new one, before it is saved. */
export function WalletEditor({ wallets, target, onClose }: { wallets: Wallet[]; target: WalletTarget; onClose: () => void }) {
  const { t, locale, error: errorText } = useI18n();
  const { changed, notify } = useData();
  const openEditor = useEditor();
  const format = useFormat();
  // What was on the screen when the window opened; the server refuses if it has changed since.
  const [known] = useState(wallets);
  const ids = known.map((wallet) => wallet.id);
  const options = WALLETS.filter((kind) => nextId(kind, ids));
  const total = known.reduce((sum, wallet) => sum + wallet.balance, 0);

  const [kind, setKind] = useState<WalletKind>(target === 'total' ? 'cash' : target === 'new' ? options[0] ?? 'humo' : kindOf(target));
  const id = target === 'total' ? 'cash' : target === 'new' ? nextId(kind, ids) ?? kind : target;
  const isCard = target !== 'total' && target !== 'new' && target !== 'cash';
  const own = target === 'new' ? undefined : known.find((wallet) => wallet.id === id);
  // A second card of one kind asks for a name at once, to tell them apart.
  const named = isCard || (target === 'new' && numberOf(id) > 1);
  const [name, setName] = useState(isCard ? own?.name ?? '' : '');
  // A card may count in a currency of its own. What it held is then shown in the one picked now.
  const seen = target === 'total' ? format.currency : own?.currency ?? format.currency;
  const [currency, setCurrency] = useState(seen);
  const decimals = currencyDecimals(currency);
  const canPick = isCard || target === 'new';
  const rates = useResource<Rates>(canPick ? '/me/rates' : null, 0);
  const between = (from: string, to: string) => (from === to ? 1 : rates.data ? conversionFactor(rates.data.uzs, from, to) : null);
  const held = target === 'total' ? total : own?.own ?? 0;
  const before = convert(held, between(seen, currency) ?? 1);
  const [amount, setAmount] = useState(target !== 'new' && held > 0 ? amountToInput(held, decimals) : '');
  // The sum typed last, so going through several currencies and back loses nothing.
  const [typedIn, setTypedIn] = useState<{ value: number; currency: string } | null>(null);
  function changeCurrency(next: string) {
    const factor = between(typedIn?.currency ?? seen, next);
    if (factor === null) return setError({ code: 'rates_unavailable' });
    setError(null);
    setCurrency(next);
    // A new card starts with what its owner types; there is nothing to convert.
    const value = typedIn?.value ?? held;
    if (target !== 'new') setAmount(value > 0 ? amountToInput(convert(value, factor), currencyDecimals(next)) : '');
  }
  const names = useMemo(() => currencyName(locale), [locale]);
  const [step, setStep] = useState<'form' | 'warning' | 'remove'>('form');
  // The sum of a card is only shown until its pencil is pressed. The pencil of the balance has been pressed already.
  const [editing, setEditing] = useState(target === 'total' || target === 'new');
  /** The pencil comes back when the sum is left for something else: after the press, or the button under it would move away from the finger. */
  const pressed = useRef(false);
  function leave() {
    const close = () => setTimeout(() => { if (document.activeElement?.id !== 'amount') setEditing(false); }, 60);
    if (pressed.current) addEventListener('pointerup', close, { once: true });
    else close();
  }
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  // An empty field shows a zero and means it. At zero and below it starts empty: left so, nothing was changed.
  const typed = amount === '' && target !== 'new' ? Math.min(before, 0) : parseAmount(amount, decimals);
  const moved = currency !== seen;
  const difference = (typed ?? 0) - before;
  // Today, until another day is picked or was saved before; new money came in today too.
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? ((difference <= 0 && own?.date) || today());
  const newDate = target !== 'total' && date && date !== own?.date ? date : undefined;
  const amountError = error?.field === 'amount' ? errorText(error.code) : null;

  async function run(action: () => Promise<void>, message: string) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
      changed();
      notify(message);
      onClose();
    } catch (reason) {
      const code = errorCode(reason);
      setError({ code, field: reason instanceof ApiError ? reason.field : undefined });
      if (reason instanceof ApiError && ['amount', 'name', 'date'].includes(reason.field ?? '')) setStep('form');
      if (['balance_changed', 'currency_changed', 'wallet_not_found'].includes(code)) changed();
      sending.current = false;
      setBusy(false);
    }
  }

  const renamed = isCard && name.trim() !== own?.name;
  const parts = target === 'total' ? spreadDifference(known, difference) : [];
  const save = () => run(
    // One after another: if one is refused, those before it are saved and the window says that the sums have changed.
    target === 'total' ? async () => {
      for (const { wallet, own } of parts) await api(`/wallets/${wallet.id}`, { method: 'PUT', body: { balance: own, from: wallet.own, currency: wallet.currency, ...(own > wallet.own && { date: today() }) } });
    } : () => api(`/wallets/${id}`, { method: 'PUT', body: { balance: before + difference, from: held, currency: seen, into: currency, ...(named && { name }), date: newDate } }),
    t(target === 'new' ? 'wallet.added' : difference || moved ? 'wallet.changed' : renamed ? 'wallet.saved' : 'wallet.dateChanged'),
  );

  function next(event: FormEvent) {
    event.preventDefault();
    // A new card may stay empty; otherwise a sum has to be there, and zero is a sum too.
    if (typed === null && !(target === 'new' && !amount)) return setError({ code: 'sum_required', field: 'amount' });
    if ((typed ?? 0) > MAX_AMOUNT || parts.some(({ to }) => Math.abs(to) > MAX_AMOUNT)) return setError({ code: 'amount_too_big', field: 'amount' });
    if (target !== 'total' && !date) return setError({ code: 'invalid_date', field: 'date' });
    if (newDate && newDate > today()) return setError({ code: 'date_in_future', field: 'date' });
    setError(null);
    // Adding a card changes nothing that was there, so it needs no warning.
    if ((difference || moved) && target !== 'new') return setStep('warning');
    if (target === 'new' || renamed || newDate) return void save();
    onClose();
  }

  const label = walletName(t, id, isCard ? name.trim() : own?.name);
  const title = step === 'warning' ? (target === 'total' ? t('wallet.warning') : t('wallet.warningOne', { name: label })) : step === 'remove' ? t('wallet.removeTitle')
    : target === 'total' ? t('wallet.changeTotal') : target === 'new' ? t('wallet.add') : isCard ? t('wallet.editCard', { name: walletName(t, id) }) : t('wallet.cash');
  const formError = <FormError>{error && !['amount', 'name', 'date'].includes(error.field ?? '') ? errorText(error.code) : null}</FormError>;

  if (step !== 'form') {
    return (
      <Sheet key={step} title={title} onClose={onClose} dock>
        <div className="editor">
          <div className="editor__body warning">
            <span className="warning__icon"><TriangleAlert size={24} aria-hidden="true" /></span>
            {step === 'warning' ? (
              <>
                <div>
                  <p className="warning__was"><Amount text={t('wallet.was', { sum: format.moneyIn(held, seen) })} /></p>
                  <p className="warning__sum" style={{ '--length': format.moneyIn(before + difference, currency).length } as object}><span className="sr-only">{t('wallet.to')} </span><Amount text={format.moneyIn(before + difference, currency)} /></p>
                </div>
                {/* The total is made of wallets, so it says which of them change. */}
                <p>{known.length > 1 && parts.map(({ wallet, own }) => <Fragment key={wallet.id}><Amount text={t('wallet.becomes', { name: walletName(t, wallet.id, wallet.name), sum: format.moneyIn(own, wallet.currency) })} /> </Fragment>)}{t('wallet.warningText')}</p>
              </>
            ) : <p><Amount text={t('wallet.removeText', { sum: format.moneyIn(held, seen) })} /></p>}
            {formError}
          </div>
          <footer className="editor__foot">
            <Button variant="line" autoFocus disabled={busy} onClick={() => { setError(null); setStep('form'); }}>{t('common.cancel')}</Button>
            {step === 'warning'
              ? <Button className="grow" busy={busy} busyLabel={t('common.saving')} onClick={save}>{t('wallet.confirm')}</Button>
              : <Button variant="danger" className="grow" busy={busy} busyLabel={t('common.deleting')}
                  onClick={() => run(() => api(`/wallets/${id}`, { method: 'DELETE' }), t('wallet.removed'))}>{t('wallet.remove')}</Button>}
          </footer>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet key="form" title={title} onClose={onClose} dock action={isCard && <TrashButton label={t('wallet.remove')} disabled={busy} onClick={() => setStep('remove')} />}>
      <form className="editor" onSubmit={next} noValidate onPointerDownCapture={() => {
        pressed.current = true;
        for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => { pressed.current = false; }, { once: true });
      }}>
        <div className="editor__body">
          {target === 'new' && (
            <fieldset className="wallet-kinds">
              <legend className="sr-only">{t('wallet.which')}</legend>
              {options.map((option) => (
                <label key={option}>
                  <input type="radio" name="kind" value={option} checked={option === kind} onChange={() => setKind(option)} />
                  <span className="wallet" data-wallet={option}>
                    <Figure kind={option} />
                    <span className="wallet__name"><Mark kind={option} />{option === 'uzum' && <VisaMark />}</span>
                    <strong>{t(`wallet.${option}`)}</strong>
                    <Check size={20} aria-hidden="true" />
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {named && (
            <Field label={t('wallet.name')} name="cardName" value={name} maxLength={LIMITS.wallet} placeholder={t('wallet.namePlaceholder')} autoComplete="off"
              error={error?.field === 'name' ? errorText(error.code) : null} onChange={(event) => setName(event.target.value)} />
          )}
          {canPick && (
            <label className="field">
              <span className="field__label">{t('wallet.currency')}</span>
              <span className="select currency-select"><CurrencySign currency={currency} /><select value={currency} onChange={(event) => changeCurrency(event.target.value)}>
                {Object.keys(CURRENCIES).map((code) => <option key={code} value={code}>{DRAWS_OPTIONS ? <><CurrencySign currency={code} /><span>{code} · {names(code)}</span></> : `${code} · ${names(code)}`}</option>)}
              </select></span>
            </label>
          )}
          <div>
            <p className="wallet-label" id="sum-label">{t(target === 'new' ? 'wallet.sumNew' : target === 'total' ? 'wallet.sumTotal' : 'wallet.sum')}</p>
            {editing || amountError ? <AmountInput label={t(target === 'total' ? 'overview.balance' : 'editor.amount')} describedBy="sum-label" currency={currency} value={amount} error={amountError} autoFocus={target !== 'new'} onLeave={target === 'total' || target === 'new' ? undefined : leave}
              onChange={(value) => { setAmount(value); setError(null); const sum = parseAmount(value, decimals); setTypedIn(sum === null ? null : { value: sum, currency }); }} />
              : (
                // At once, inside the press: only then a phone opens its keyboard.
                <button type="button" className="amount__line amount__open" style={{ '--length': Math.max(amount.length, 5) + format.unitOf(currency).length * 1.1 + 2 /* the pencil */ } as object} onClick={() => flushSync(() => setEditing(true))}>
                  <span><Amount text={amount || '0'} /></span> <span className="amount__word">{format.unitOf(currency)}</span>
                  <span className="sr-only">. {t('wallet.editSum')}</span>
                  <PencilLine size={16} aria-hidden="true" />
                </button>
              )}
            {target !== 'new' && <Fold hidden={!editing && !difference}><p className="caution"><strong><TriangleAlert size={16} aria-hidden="true" />{t('wallet.caution')}</strong> <span>{t(target === 'total' ? 'wallet.cautionTotal' : 'wallet.cautionOne')}</span> <span>{t('wallet.cautionNext')}</span></p></Fold>}
            {before < 0 && <p className="wallet-label"><Amount text={t('wallet.now', { sum: format.moneyIn(before, currency) })} /></p>}
          </div>
          {target !== 'total' && (
            <div className="wallet-date">
              <DateField label={t('wallet.date')} value={date} min="1970-01-01" max={today()} error={error?.field === 'date' ? errorText(error.code) : null}
                onChange={(value) => { setPicked(value); setError(null); }} />
              {/* With nothing else there is nowhere to move the money. */}
              {target !== 'new' && known.length > 1 && (
                <button type="button" className="wallet-date__move" aria-label={t('transfer.start')} title={t('transfer.start')} onClick={() => { onClose(); openEditor({ type: 'expense', transfer: { from: target } }); }}>
                  <ArrowLeftRight size={20} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          {formError}
        </div>
        <footer className="editor__foot">
          <Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t(target === 'new' ? 'wallet.add' : typed !== null && (difference || moved) ? 'wallet.next' : 'common.save')}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
