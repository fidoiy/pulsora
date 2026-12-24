import { ArrowLeftRight } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { DEBT_STEP } from '../../shared/categories';
import type { Transaction, Transfer } from '../../shared/types';
import { useI18n } from '../i18n';
import { useData } from '../lib/data';
import { useFormat } from '../lib/format';
import { CategoryIcon } from './icons';
import { Amount } from './ui';
import { useEditor } from './Layout';
import { walletName } from './Wallets';

/** What a tile needs to know about a record. */
function useRecord() {
  const { t, categoryName } = useI18n();
  const { categoryById, freshId, wallets } = useData();
  const purses = wallets.data?.wallets ?? [];
  const format = useFormat();
  const openEditor = useEditor();
  const nameOf = (id: Transaction['wallet'] | null) => (id ? walletName(t, id, purses.find((one) => one.id === id)?.name) : t('transfer.gone'));
  return (item: Transaction | Transfer) => {
    if (item.type === 'transfer') {
      return {
        color: 'blue', debt: undefined, icon: <span className="tile" data-color="blue" aria-hidden="true"><ArrowLeftRight size={20} /></span>, name: t('transfer.title'), day: format.day(item.date),
        paid: `${nameOf(item.from.wallet)} → ${nameOf(item.to.wallet)}`, paidLabel: '', sign: '' as const, fresh: item.id === freshId || undefined,
        show: () => openEditor({ type: 'expense', transfer: item }),
      };
    }
    const category = item.categoryId ? categoryById.get(item.categoryId) : undefined;
    return {
      color: category?.color ?? 'slate',
      debt: DEBT_STEP[category?.slug ?? ''],
      icon: <CategoryIcon category={category} />,
      name: category ? categoryName(category) : t('common.uncategorized'),
      day: format.day(item.date),
      // With cash alone there is nothing to tell apart.
      paid: purses.length > 1 ? nameOf(item.wallet) : undefined,
      paidLabel: t(item.type === 'income' ? 'wallet.received' : 'wallet.paid'),
      sign: item.type === 'income' ? '+' as const : '−' as const,
      fresh: item.id === freshId || undefined,
      show: () => openEditor({ type: item.type, transaction: item }),
    };
  };
}

/**
 * When one record comes or goes, the others slide to their new places instead of jumping.
 * A new filter changes the whole list at once, and there nothing slides.
 */
function useSlide(items: (Transaction | Transfer)[]) {
  const list = useRef<HTMLUListElement>(null);
  const places = useRef(new Map<string, { left: number; top: number }>());
  const width = useRef(0);
  useLayoutEffect(() => {
    const before = places.current;
    const after = new Map<string, { left: number; top: number }>();
    const rows = [...(list.current?.children ?? [])] as HTMLElement[];
    rows.forEach((row, index) => after.set(items[index]!.id, { left: row.offsetLeft, top: row.offsetTop }));
    places.current = after;
    // Places from before the window changed its width mean nothing now.
    const resized = width.current !== list.current?.offsetWidth;
    width.current = list.current?.offsetWidth ?? 0;
    const gone = [...before.keys()].filter((id) => !after.has(id)).length;
    const come = [...after.keys()].filter((id) => !before.has(id)).length;
    if (resized || !before.size || gone > 1 || come > 1 || gone + come === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    rows.forEach((row, index) => {
      const old = before.get(items[index]!.id);
      if (!old) return;
      const x = old.left - row.offsetLeft;
      const y = old.top - row.offsetTop;
      if (x || y) row.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.23, 1, .32, 1)' });
    });
  }, [items]);
  return list;
}

/** Records as tiles: the category, the amount in colour, then the day and the description. */
export function TransactionTiles({ items, month }: {
  items: (Transaction | Transfer)[];
  /** The income of one month: its records, expenses too, then show how large they are next to it. */
  month?: { period: string; income: number };
}) {
  const { t } = useI18n();
  const format = useFormat();
  const record = useRecord();
  const list = useSlide(items);
  return (
    <ul ref={list} className="records">
      {items.map((item) => {
        const { color, debt, icon, name, day, paid, paidLabel, sign, fresh, show } = record(item);
        const amount = sign + format.number(item.amount);
        const share = item.type !== 'transfer' && month?.income && item.date.startsWith(month.period) ? item.amount / month.income : 0;
        const percent = format.percent(share);
        return (
          <li key={item.id}>
            <button type="button" className="record" data-color={color} data-debt={debt} data-fresh={fresh} style={{ '--length': amount.length } as object} onClick={show}>
              <span className="sr-only">{t('editor.details')}: </span>
              {icon}
              <span className="record__name">{name}</span>
              <span className="record__amount" data-type={item.type}><Amount text={amount} /> <span>{format.unit}</span></span>
              {share > 0 && (
                <span className="record__share" title={t('overview.shareIncome')}>
                  {percent}<span className="sr-only"> {t('overview.shareIncome')}</span>
                </span>
              )}
              <span className="record__note">{day}{paid && <> · <span className="sr-only">{paidLabel} </span>{paid}</>}{item.note && ` · ${item.note}`}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
