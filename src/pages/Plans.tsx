import { Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { periodOf } from '../../shared/dates';
import type { Category, Repeat, Summary } from '../../shared/types';
import { useEditor } from '../components/Layout';
import { DebtRow, LimitEditor, limitsOf, LimitRow, RepeatEditor, RepeatRow, useDebts, useRepeats } from '../components/Plans';
import { LoadError, Skeleton } from '../components/ui';
import { useI18n } from '../i18n';
import { useData, useResource } from '../lib/data';
import { today } from '../lib/format';

/** One kind of plan: its name, a button to add one, and the list, or what it is for while there is none. */
function Group({ title, add, onAdd, empty, children }: { title: string; add: string; onAdd: () => void; empty: string; children: ReactNode[] }) {
  return (
    <section className="plans__group">
      <div className="plans__head">
        <h2>{title}</h2>
        <button type="button" className="round-btn" aria-label={add} onClick={onAdd}><Plus size={20} aria-hidden="true" /></button>
      </div>
      {children.length ? <ul className="settings__group plans__list">{children}</ul> : <p className="plans__hint">{empty}</p>}
    </section>
  );
}

/** Debts, records that come again, and limits of categories. */
export function Plans() {
  const { t } = useI18n();
  const { version, categories } = useData();
  const openEditor = useEditor();
  const now = today();
  const debts = useDebts();
  const repeats = useRepeats();
  const summary = useResource<Summary>(`/summary?view=month&period=${periodOf('month', now)}&today=${now}`, version);
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const [limit, setLimit] = useState<{ category?: Category } | null>(null);

  const list = categories.data?.categories;
  const failed = [debts, repeats, summary, categories].find(({ error }) => error);
  const ready = debts.data && repeats.data && summary.data && list;
  const lent = list?.find(({ slug }) => slug === 'debtLent') ?? list?.find(({ slug }) => slug === 'debtExpense');
  return (
    <div className="settings plans">
      <header className="page-head"><h1>{t('plans.title')}</h1></header>
      {ready ? <>
        <Group title={t('plans.debts')} add={t('plans.addDebt')} empty={t('plans.noDebts')} onAdd={() => openEditor({ type: 'expense', draft: { categoryId: lent?.id ?? null } })}>
          {debts.data!.debts.map((debt) => <DebtRow key={`${debt.side}${debt.person}`} debt={debt} />)}
        </Group>
        <Group title={t('plans.repeats')} add={t('plans.addRepeat')} empty={t('plans.noRepeats')} onAdd={() => openEditor({ type: 'expense', draft: { every: 'month' } })}>
          {repeats.data!.repeats.map((one) => <RepeatRow key={one.id} repeat={one} onOpen={() => setRepeat(one)} />)}
        </Group>
        <Group title={t('plans.limits')} add={t('plans.newLimit')} empty={t('plans.noLimits')} onAdd={() => setLimit({})}>
          {limitsOf(list, summary.data!).map((one) => <LimitRow key={one.category.id} limit={one} onOpen={() => setLimit(one)} />)}
        </Group>
      </> : failed ? <LoadError code={failed.error!} onRetry={failed.reload} /> : <Skeleton rows={6} />}
      {repeat && <RepeatEditor repeat={repeat} onClose={() => setRepeat(null)} />}
      {limit && <LimitEditor category={limit.category} onClose={() => setLimit(null)} />}
    </div>
  );
}
