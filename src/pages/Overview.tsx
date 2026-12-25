import { ArrowLeftRight, Eye, EyeOff, Pencil, Plus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'wouter';
import { periodOf } from '../../shared/dates';
import { CURRENCIES } from '../../shared/money';
import { PLANS } from '../../shared/pages';
import type { Summary } from '../../shared/types';
import { Cover, Fold } from '../components/Cover';
import { CategoryIcon, ExpenseIcon, IncomeIcon } from '../components/icons';
import { useEditor } from '../components/Layout';
import { Reminders } from '../components/Plans';
import { TransactionTiles } from '../components/TransactionTiles';
import { WalletEditor, WalletRow, type WalletTarget } from '../components/Wallets';
import { Amount, Button, Count, LoadError, Skeleton, Words } from '../components/ui';
import { useI18n } from '../i18n';
import { useData, useResource } from '../lib/data';
import { today, useFormat } from '../lib/format';
import { addSearch, useRecords, useSearch } from '../lib/records';

/** Covers the balance when somebody looks over the shoulder. Remembered on this device. */
function useHidden() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem('balance') === 'hidden';
    } catch {
      return false;
    }
  });
  const change = (next: boolean) => {
    setHidden(next);
    try {
      if (next) localStorage.setItem('balance', 'hidden');
      else localStorage.removeItem('balance');
    } catch {
      // Private mode: the choice lasts until the page is closed.
    }
  };
  return [hidden, change] as const;
}

/** The latest records, or those a search finds: by a word, or by a category with one press. */
function Latest() {
  const { t, categoryName, error: errorText } = useI18n();
  const { version, categories, wallets } = useData();
  const [open, setOpen] = useState(false);
  const { text, setText, search, pick } = useSearch();
  const all = categories.data?.categories ?? [];
  const params = new URLSearchParams(search ? {} : { limit: '15' });
  // Only the browser knows how a transfer is called: its name finds all of them, other words look in their descriptions.
  const word = t('transfer.title');
  params.set('transfers', search && word.toLowerCase().includes(search.toLowerCase()) ? 'all' : '1');
  addSearch(params, search, all, categoryName);
  const { items, page, cursor, more, ...first } = useRecords(`/transactions?${params}`, version);
  // Income and expenses may have a category with the same name: one press finds both.
  const named = [...new Map(all.map((category) => [categoryName(category), category]))];
  const toggle = () => {
    setOpen(!open);
    pick('');
  };
  return (
    <section className="latest">
      <div className="latest__head">
        <h2>{t(search ? 'overview.found' : 'overview.recent')}</h2>
        <button type="button" aria-label={t(open ? 'overview.closeSearch' : 'overview.search')} aria-expanded={open} onClick={toggle}>
          {open ? <X size={20} aria-hidden="true" /> : <Search size={20} aria-hidden="true" />}
        </button>
      </div>
      {open && (
        <div className="latest__search">
          <label className="search">
            <span className="sr-only">{t('history.search')}</span>
            <Search size={20} aria-hidden="true" />
            <input type="search" autoFocus value={text} maxLength={100} placeholder={t('history.search')} enterKeyHint="search"
              onChange={(event) => setText(event.target.value)} onKeyDown={(event) => event.key === 'Escape' && toggle()} />
          </label>
          <ul className="chips" aria-label={t('nav.categories')}>
            {named.map(([name, category]) => (
              <li key={name}>
                <button type="button" aria-pressed={text === name} onClick={() => pick(text === name ? '' : name)}><CategoryIcon category={category} size={16} />{name}</button>
              </li>
            ))}
            {wallets.data?.transfers && (
              <li><button type="button" aria-pressed={text === word} onClick={() => pick(text === word ? '' : word)}><span className="tile" data-color="blue"><ArrowLeftRight size={16} aria-hidden="true" /></span>{word}</button></li>
            )}
          </ul>
        </div>
      )}
      {page ? (
        <div data-stale={first.loading && search ? true : undefined}>
          {items.length ? <TransactionTiles items={items} /> : <p className="empty-line">{t('overview.notFound')}</p>}
          {more.error && <p className="form-error" role="alert">{errorText(more.error)}</p>}
          {cursor && <Button variant="line" busy={more.busy} busyLabel={`${t('common.loading')}…`} onClick={more.load}>{t('history.more')}</Button>}
        </div>
      ) : first.error ? <LoadError code={first.error} onRetry={first.reload} /> : <Skeleton />}
    </section>
  );
}

/** Only what matters every day: what is left, this month, and the latest records. The rest lives in Stats. */
export function Overview() {
  const { t } = useI18n();
  const format = useFormat();
  const { version, wallets } = useData();
  const [wallet, setWallet] = useState<WalletTarget | null>(null);
  const openEditor = useEditor();
  const [hidden, setHidden] = useHidden();
  const now = today();
  const summary = useResource<Summary>(`/summary?view=month&period=${periodOf('month', now)}&today=${now}`, version);

  const data = summary.data;
  const purses = wallets.data?.wallets;
  const failed = summary.error ? summary : wallets.error ? wallets : null;
  if (!data || !purses) return failed ? <LoadError code={failed.error!} onRetry={failed.reload} /> : <div className="page-skeleton"><Skeleton rows={6} /></div>;

  // Everything there is: the records and the sums set by hand.
  const balance = purses.reduce((sum, { balance }) => sum + balance, 0);
  const noRecords = !data.allTime.income && !data.allTime.expense;
  const isNew = noRecords && !balance && purses.length === 1;
  // The sign of the currency, the fraction and the word look the same.
  // From a million on the large sum is short, "1.25 Mln", and the exact one stands under it.
  const large = format.large(balance);
  const exact = format.number(Math.abs(balance));
  const [whole = '', fraction] = large ? [large.number] : exact.split('.');
  const minus = balance < 0 ? '−' : '';
  const sign = CURRENCIES[format.currency]?.sign;
  const unit = sign ? undefined : format.unit;
  const word = large?.word ?? unit;
  const digits = whole.replace(/\D/g, '').length;
  // A comma takes about half the room of a digit. Covered and shown sums share one size, so nothing jumps.
  const length = Math.max(digits + (whole.length - digits) * 0.5 + (fraction ? 2.5 : 0) + (minus ? 1 : 0) + (sign ? 1.2 : 0) + (word ? word.length * 1.15 + 0.5 : 0), 7);
  // The sums of the month are written like the balance: "+19.66 Mln".
  const month = (type: 'income' | 'expense') => {
    const amount = data.current[type];
    const large = format.large(amount);
    const signed = `${type === 'income' ? '+' : '−'}${large ? `${large.number}\u00a0${large.word}` : format.number(amount)}`;
    return large ? <Count id={`month-${type}`} text={signed} /> : <Amount count={`month-${type}`} text={signed} />;
  };
  const value = (
    <>
      {minus && minus}
      {sign && <span className="balance__sign">{sign}</span>}
      <Count id="balance" text={whole} />
      {fraction && <small className="cents"><Count id="balance-cents" text={`.${fraction}`} /></small>}
      {word && <small className="balance__word"><Count id="balance-word" text={word} /></small>}
    </>
  );
  return (
    <div className="home">
      <h1 className="sr-only">{t('overview.title')}</h1>
      <section className="balance">
        <div className="balance__name">
          <h2>{t('overview.balance')}</h2>
          <button type="button" className="balance__edit" aria-label={t('wallet.edit')} onClick={() => setWallet('total')}><Pencil size={16} aria-hidden="true" /></button>
        </div>
        <p className="balance__value" data-hidden={hidden || undefined} style={{ '--length': length } as object}>
          <Cover hidden={hidden}>{value}</Cover>
        </p>
        {large && <Fold hidden={hidden}><p className="balance__exact">{minus}{sign}<Amount count="balance-exact" text={exact} />{unit && `\u00a0${unit}`}</p></Fold>}
        {!isNew && (
          <div className="balance__row">
            <div className="balance__month">
              <span aria-hidden="true">{t('history.thisMonth')}</span>
              {(['income', 'expense'] as const).map((type) => (
                <Link key={type} href={type === 'income' ? '/income' : '/expenses'}>
                  <span className="sr-only">{t(type === 'income' ? 'overview.incomeMonth' : 'overview.expenseMonth')}: </span>
                  {type === 'income' ? <IncomeIcon size={16} data-type={type} aria-hidden="true" /> : <ExpenseIcon size={16} data-type={type} aria-hidden="true" />}
                  <strong><Cover hidden={hidden}>{month(type)}</Cover></strong>
                </Link>
              ))}
              <button type="button" className="balance__eye" aria-label={t(hidden ? 'overview.show' : 'overview.hide')} onClick={() => setHidden(!hidden)}>
                {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {/* On a phone the button is in the bar at the bottom */}
            <button type="button" className="balance__add" data-morph aria-label={t('nav.addRecord')} onClick={() => openEditor({ type: 'expense' })}>
              <Plus size={20} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      <WalletRow wallets={purses} hidden={hidden} onOpen={setWallet} />
      {wallet && <WalletEditor wallets={purses} target={wallet} onClose={() => setWallet(null)} />}

      {PLANS && <Reminders summary={data} />}

      {noRecords && !wallets.data!.transfers ? (
        <section className="card welcome">
          <h2><Words text={t('overview.welcome')} /></h2>
          <p>{t('overview.welcomeText')}</p>
          <div className="btns">
            <Button data-type="income" onClick={() => openEditor({ type: 'income' })}><IncomeIcon size={20} aria-hidden="true" />{t('overview.addIncome')}</Button>
            <Button data-type="expense" onClick={() => openEditor({ type: 'expense' })}><ExpenseIcon size={20} aria-hidden="true" />{t('overview.addExpense')}</Button>
          </div>
        </section>
      ) : (
        <Latest />
      )}
    </div>
  );
}
