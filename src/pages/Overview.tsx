import { ArrowDownLeft, ArrowUpRight, Eye, EyeOff, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'wouter';
import { periodOf } from '../../shared/dates';
import { CURRENCIES } from '../../shared/money';
import type { Summary, TransactionPage } from '../../shared/types';
import { Cover } from '../components/Cover';
import { useEditor } from '../components/Layout';
import { TransactionTiles } from '../components/TransactionTiles';
import { Amount, Button, Count, LoadError, Skeleton, Words } from '../components/ui';
import { useI18n } from '../i18n';
import { useData, useResource } from '../lib/data';
import { today, useFormat } from '../lib/format';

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

/** Only what matters every day: what is left, this month, and the latest records. The rest lives in Stats. */
export function Overview() {
  const { t } = useI18n();
  const format = useFormat();
  const { version } = useData();
  const openEditor = useEditor();
  const [hidden, setHidden] = useHidden();
  const now = today();
  const summary = useResource<Summary>(`/summary?view=month&period=${periodOf('month', now)}&today=${now}`, version);
  const recent = useResource<TransactionPage>('/transactions?limit=5', version);

  const data = summary.data;
  if (!data) return summary.error ? <LoadError code={summary.error} onRetry={summary.reload} /> : <div className="page-skeleton"><Skeleton rows={6} /></div>;

  const balance = data.allTime.income - data.allTime.expense;
  const isNew = !data.allTime.income && !data.allTime.expense;
  // The sign of the currency, the fraction and the word look the same.
  const [whole = '', fraction] = format.number(Math.abs(balance)).split('.');
  const minus = balance < 0 ? '−' : '';
  const { sign, word } = CURRENCIES[format.currency] ?? { word: format.currency };
  const digits = whole.replace(/\D/g, '').length;
  // A comma takes about half the room of a digit. Covered and shown sums share one size, so nothing jumps.
  const length = Math.max(digits + (whole.length - digits) * 0.5 + (fraction ? 2.5 : 0) + (minus ? 1 : 0) + (sign ? 1.2 : 0) + (word ? word.length * 1.15 + 0.5 : 0), 7);
  // Exact sums while both fit on one line of a phone, short ones ("+1.2B") after that.
  const sums = [data.current.income, data.current.expense].map((sum) => format.number(sum));
  const sum = (amount: number) => (sums.join('').length > 26 ? format.compact(amount) : format.number(amount));
  const month = { income: `+${sum(data.current.income)}`, expense: `−${sum(data.current.expense)}` };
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
        <h2 className="balance__name">{t('overview.balance')}</h2>
        <p className="balance__value" data-hidden={hidden || undefined} style={{ '--length': length } as object}>
          <Cover hidden={hidden}>{value}</Cover>
        </p>
        {!isNew && (
          <div className="balance__row">
            <div className="balance__month">
              <span aria-hidden="true">{t('history.thisMonth')}</span>
              {(['income', 'expense'] as const).map((type) => (
                <Link key={type} href={type === 'income' ? '/income' : '/expenses'}>
                  <span className="sr-only">{t(type === 'income' ? 'overview.incomeMonth' : 'overview.expenseMonth')}: </span>
                  {type === 'income' ? <ArrowDownLeft size={15} strokeWidth={2} data-type={type} aria-hidden="true" /> : <ArrowUpRight size={15} strokeWidth={2} data-type={type} aria-hidden="true" />}
                  <strong><Cover hidden={hidden}><Amount count={`month-${type}`} text={month[type]} /></Cover></strong>
                </Link>
              ))}
              <button type="button" className="balance__eye" aria-label={t(hidden ? 'overview.show' : 'overview.hide')} onClick={() => setHidden(!hidden)}>
                {hidden ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
              </button>
            </div>
            {/* On a phone the button is in the bar at the bottom */}
            <button type="button" className="balance__add" data-morph aria-label={t('nav.addRecord')} onClick={() => openEditor({ type: 'expense' })}>
              <Plus size={20} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {isNew ? (
        <section className="card welcome">
          <h2><Words text={t('overview.welcome')} /></h2>
          <p>{t('overview.welcomeText')}</p>
          <div className="btns">
            <Button onClick={() => openEditor({ type: 'income' })}>{t('overview.addIncome')}</Button>
            <Button variant="line" onClick={() => openEditor({ type: 'expense' })}>{t('overview.addExpense')}</Button>
          </div>
        </section>
      ) : (
        <section className="latest">
          <h2>{t('overview.recent')}</h2>
          {recent.data ? <TransactionTiles items={recent.data.items} month={{ period: data.period, income: data.current.income }} />
            : recent.error ? <LoadError code={recent.error} onRetry={recent.reload} />
            : <Skeleton />}
        </section>
      )}
    </div>
  );
}
