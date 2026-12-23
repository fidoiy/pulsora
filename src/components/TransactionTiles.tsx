import { useLayoutEffect, useRef } from 'react';
import type { Transaction } from '../../shared/types';
import { useI18n } from '../i18n';
import { useData } from '../lib/data';
import { useFormat } from '../lib/format';
import { CategoryIcon } from './icons';
import { Amount } from './ui';
import { useEditor } from './Layout';

/** What a tile needs to know about a record. */
function useRecord() {
  const { t, categoryName } = useI18n();
  const { categoryById, freshId } = useData();
  const format = useFormat();
  const openEditor = useEditor();
  return (item: Transaction) => {
    const category = item.categoryId ? categoryById.get(item.categoryId) : undefined;
    return {
      category,
      name: category ? categoryName(category) : t('common.uncategorized'),
      day: format.day(item.date),
      sign: item.type === 'income' ? '+' as const : '−' as const,
      fresh: item.id === freshId || undefined,
      show: (share?: string) => openEditor({ type: item.type, transaction: item, share }),
    };
  };
}

/**
 * When one record comes or goes, the others slide to their new places instead of jumping.
 * A new filter changes the whole list at once, and there nothing slides.
 */
function useSlide(items: Transaction[]) {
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
  items: Transaction[];
  /** Totals of one month: its records then show their share of what came in or went out. */
  month?: { period: string; income: number; expense: number };
}) {
  const { t } = useI18n();
  const format = useFormat();
  const record = useRecord();
  const list = useSlide(items);
  return (
    <ul ref={list} className="records">
      {items.map((item) => {
        const { category, name, day, sign, fresh, show } = record(item);
        const amount = sign + format.number(item.amount);
        const total = month && item.date.startsWith(month.period) ? month[item.type] : 0;
        const share = total ? item.amount / total : 0;
        const percent = share < 0.01 ? `<${format.percent(0.01)}` : format.percent(share);
        return (
          <li key={item.id}>
            <button type="button" className="record" data-fresh={fresh} style={{ '--length': amount.length } as object} onClick={() => show(share > 0 ? percent : undefined)}>
              <span className="sr-only">{t('editor.details')}: </span>
              <CategoryIcon category={category} />
              <span className="record__name">{name}</span>
              <span className="record__amount" data-type={item.type}><Amount text={amount} /> <span>{format.currency}</span></span>
              {share > 0 && (
                <span className="record__share" title={t(item.type === 'income' ? 'overview.shareIncome' : 'overview.shareExpense')}>
                  {percent}<span className="sr-only"> {t(item.type === 'income' ? 'overview.shareIncome' : 'overview.shareExpense')}</span>
                </span>
              )}
              <span className="record__note">{item.note ? `${day} · ${item.note}` : day}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
