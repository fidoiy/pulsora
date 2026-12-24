import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { daysBetween, periodRange, shiftPeriod } from '../../shared/dates';
import type { Summary, TransactionType } from '../../shared/types';
import { kindOf, type WalletId } from '../../shared/wallets';
import { useI18n } from '../i18n';
import { useFormat } from '../lib/format';
import { Amount, Count } from './ui';
import { useRow, WalletBadge } from './Wallets';

/** The last day or month of the period that has already begun. */
export function lastSlotOf({ view, period }: Summary, now: string) {
  const { from, to, slots } = periodRange(view, period);
  if (now < from) return 0;
  if (now >= to) return slots;
  return view === 'year' ? Number(now.slice(5, 7)) : daysBetween(from, now) + 1;
}

/** The change against the previous period, or nothing when it is too small to mention. Beside expenses it is always red, like their sum. */
export function useChange(data: Summary) {
  const { t } = useI18n();
  const format = useFormat();
  const { view, period } = data;
  const previousName = format.periodShort(view, shiftPeriod(view, period, -1), period);
  const deltaLabel = (percent: string) =>
    t(!data.previousIsPartial ? 'overview.deltaMonth' : view === 'year' ? 'overview.deltaPartialYear' : 'overview.deltaPartial', {
      percent, period: previousName,
    });
  return (type: TransactionType) => {
    const before = data.previous[type];
    const share = before ? (data.current[type] - before) / before : 0;
    if (Math.abs(share) < 0.005) return null;
    const size = format.percent(Math.abs(share));
    return { size, previousName, up: share > 0, text: deltaLabel(`${share > 0 ? '+' : '−'}${size}`), good: type === 'income' && share > 0 };
  };
}

/** One number in three short lines: what it is, how much, and one detail. */
export function Stat({ icon, label, value, tone, wide, aside, children }: {
  icon: ReactNode; label: string; value: number; tone?: TransactionType; wide?: boolean; aside?: ReactNode; children?: ReactNode;
}) {
  const format = useFormat();
  const text = format.number(value);
  return (
    <section className="stat" data-wide={wide} style={{ '--length': text.length } as object}>
      <h2>{icon}<span>{label}</span></h2>
      {aside && <p className="stat__aside">{aside}</p>}
      <p className="figure" data-type={tone}><Amount count={`stat-${tone ?? 'left'}`} text={text} /> <span>{format.unit}</span></p>
      <div className="stat__note">{children}</div>
    </section>
  );
}

/** The top of the Income and Expenses pages: the total, and beside it how much of it went through cash and each card. */
export function TotalCard({ type, total, records, wallets }: {
  type: TransactionType; total: number; records: string;
  wallets?: { id: WalletId; name: string; amount: number }[];
}) {
  const { t } = useI18n();
  const format = useFormat();
  const text = format.number(total);
  // As on the first page: from a million on "19.66 Mln", and the exact sum under it.
  const large = format.large(total);
  return (
    <section className="card total">
      <div className="total__text page-head__total" style={{ '--length': (large?.number ?? text).length } as object}>
        <p>{t('history.total')}</p>
        <p className="total__count">{records}</p>
        <p className="figure">{large ? <Count id={`total-${type}`} text={large.number} /> : <Amount count={`total-${type}`} text={text} />} <span>{large?.word ?? format.unit}</span></p>
        {large && <p className="total__exact"><Amount count={`total-${type}-exact`} text={text} /> {format.unit}</p>}
      </div>
      {wallets && wallets.length > 0 && <Shares wallets={wallets} total={total} />}
    </section>
  );
}

/** Cash and each card with its part of the total. Two are in sight. The others are a swipe or an arrow away, and on a phone they open below. */
function Shares({ wallets, total }: { wallets: { id: WalletId; name: string; amount: number }[]; total: number }) {
  const { t } = useI18n();
  const format = useFormat();
  const { arrows, props } = useRow(wallets.length);
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="total__side" style={{ '--columns': Math.ceil(wallets.length / 2) } as object}>
      <ul id={id} className="total__wallets" data-open={open || undefined} style={{ '--count': wallets.length } as object} aria-label={t('wallet.title')} {...props}>
        {wallets.map(({ id, name, amount }) => (
          <li key={id} data-long={format.number(amount).length > 12 || undefined}>
            <WalletBadge kind={kindOf(id)} />
            <span className="total__wallet">{name}</span>
            {wallets.length > 1 && <small>{format.percent(amount / total)}</small>}
            <b><Amount text={format.number(amount)} /> <span>{format.unit}</span></b>
          </li>
        ))}
      </ul>
      {arrows}
      {wallets.length > 2 && (
        <button type="button" className="total__more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? t('history.less') : t('history.moreCards', { count: String(wallets.length - 2) })}
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
