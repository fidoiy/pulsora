import type { Transaction } from '../../shared/types';
import { useI18n } from '../i18n';
import { useData } from '../lib/data';
import { useFormat } from '../lib/format';
import { CategoryIcon } from './icons';
import { useEditor } from './Layout';

/** Records grouped by day. A row opens the record for editing. */
export function TransactionList({ items, dayTotals, heading: Heading = 'h3' }: { items: Transaction[]; dayTotals?: boolean; heading?: 'h2' | 'h3' }) {
  const { t, categoryName } = useI18n();
  const { categoryById, freshId } = useData();
  const format = useFormat();
  const openEditor = useEditor();

  const days: { date: string; items: Transaction[] }[] = [];
  for (const item of items) {
    const last = days.at(-1);
    if (last?.date === item.date) last.items.push(item);
    else days.push({ date: item.date, items: [item] });
  }

  return (
    <div className="days">
      {days.map((day) => (
        <section key={day.date}>
          <Heading className="day-head">
            <span>{format.day(day.date)}</span>
            {dayTotals && day.items.length > 1 && <span>{format.money(day.items.reduce((sum, item) => sum + item.amount, 0))}</span>}
          </Heading>
          <ul className="rows">
            {day.items.map((item) => {
              const category = item.categoryId ? categoryById.get(item.categoryId) : undefined;
              const name = category ? categoryName(category) : t('common.uncategorized');
              const amount = format.money(item.amount, item.type === 'income' ? '+' : '−');
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className="row"
                    data-fresh={item.id === freshId || undefined}
                    onClick={() => openEditor({ type: item.type, transaction: item })}
                  >
                    <span className="sr-only">{t('common.edit')}: </span>
                    <CategoryIcon category={category} />
                    <span className="row__text">
                      <span className="row__title">{item.note || name}</span>
                      {item.note && <span className="row__sub">{name}</span>}
                    </span>
                    <span className="row__amount" data-type={item.type}>{amount}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
