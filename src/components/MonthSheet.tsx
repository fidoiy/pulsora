import { useLocation, useSearch } from 'wouter';
import { isPeriod, periodOf, shiftPeriod } from '../../shared/dates';
import type { Summary } from '../../shared/types';
import { useI18n } from '../i18n';
import { monthWords } from '../i18n/intl';
import { useData, useResource } from '../lib/data';
import { today, useFormat } from '../lib/format';
import { CategoryIcon } from './icons';
import { Bar } from './Plans';
import { Amount, LoadError, Sheet } from './ui';

/** What a finished month came to. A notification opens it on the first day of the next one (worker/push.ts), at "/?month=2026-11". */
export function MonthNote() {
  const month = new URLSearchParams(useSearch()).get('month') ?? '';
  const [, navigate] = useLocation();
  if (!isPeriod('month', month) || month >= periodOf('month', today())) return null;
  return <MonthSheet key={month} month={month} onClose={() => navigate('/', { replace: true })} />;
}

function MonthSheet({ month, onClose }: { month: string; onClose: () => void }) {
  const { t, locale, categoryName } = useI18n();
  const { version, categoryById } = useData();
  const format = useFormat();
  const { data, error, reload } = useResource<Summary>(`/summary?view=month&period=${month}&today=${today()}`, version);
  // It comes up whole, not empty first.
  if (!data && !error) return null;
  const title = t('month.title', { month: monthWords(locale, month).of });
  if (!data) return <Sheet title={title} dock narrow onClose={onClose}><div className="editor"><div className="editor__body"><LoadError code={error!} onRetry={reload} /></div></div></Sheet>;

  const { income, expense } = data.current;
  const net = income - expense;
  // Like the balance: from a million on "+6.4 Mln", and the exact sum under it.
  const large = format.large(net);
  const sign = net > 0 ? '+' : net < 0 ? '−' : undefined;
  const word = t(!income && !expense ? 'month.empty' : net < 0 ? 'month.over' : 'month.left');
  const top = data.categories.filter(({ type }) => type === 'expense').sort((a, b) => b.amount - a.amount).slice(0, 3);
  const before = monthWords(locale, shiftPeriod('month', month, -1)).to;
  /** Against the month before; nothing when there was none, or hardly a change */
  const change = (type: 'income' | 'expense') => {
    const share = data.previous[type] ? data.current[type] / data.previous[type] - 1 : 0;
    if (Math.abs(share) < 0.005) return null;
    const percent = `${share > 0 ? '+' : '−'}${format.percent(Math.abs(share))}`;
    return <small data-good={share > 0 === (type === 'income')}>{t('month.change', { percent, month: before })}</small>;
  };
  return (
    <Sheet title={title} dock narrow onClose={onClose}>
      <div className="editor month">
        {/* Nothing inside takes the focus, so on a small screen the keys scroll the window itself. */}
        <div className="editor__body" tabIndex={0} role="group" aria-label={title}>
          <div className="goal month__total">
            <strong><Amount text={large ? `${sign}${large.number}\u00a0${large.word}` : format.money(Math.abs(net), sign)} /></strong>
            <p>{large ? <Amount text={`${format.money(Math.abs(net))} · ${word}`} /> : word}</p>
          </div>
          {(income > 0 || expense > 0) && (
            <div className="month__pair">
              <div><p>{t('nav.income')}</p><b><Amount text={format.brief(income)} /></b>{change('income')}</div>
              <div><p>{t('nav.expenses')}</p><b><Amount text={format.brief(expense)} /></b>{change('expense')}</div>
            </div>
          )}
          {top.length > 0 && (
            <section>
              <h3 className="wallet-label">{t('month.top')}</h3>
              <ul className="settings__group plans__list month__top">
                {top.map(({ categoryId, amount }) => {
                  const category = categoryId ? categoryById.get(categoryId) : undefined;
                  const share = amount / expense;
                  return (
                    <li key={categoryId ?? 'none'} className="plan">
                      <div className="row">
                        <CategoryIcon category={category} />
                        <span className="row__text">
                          <span className="plan__line">
                            <span className="row__title">{category ? categoryName(category) : t('common.uncategorized')}</span>
                            <span className="plan__sum" aria-hidden="true">{format.percent(share)}</span>
                          </span>
                          <span className="row__sub"><Amount text={format.number(amount)} /></span>
                        </span>
                        <Bar share={share} said={format.percent(share)} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </div>
    </Sheet>
  );
}
