import { Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { periodOf } from '../../shared/dates';
import { limitsOf } from '../../shared/limits';
import { LENDING } from '../../shared/pages';
import type { Category, Goal, Repeat, Summary } from '../../shared/types';
import { PageBack } from '../components/Back';
import { GoalEditor, GoalRow, GoalSheet, useGoals } from '../components/Goals';
import { useEditor } from '../components/Layout';
import { DebtRow, LimitEditor, LimitRow, RepeatEditor, RepeatRow, useDebts, useRepeats } from '../components/Plans';
import { LoadError, Skeleton } from '../components/ui';
import { useI18n } from '../i18n';
import { useData, useResource } from '../lib/data';
import { today } from '../lib/format';

/** One kind of plan: its name, every plan on a card of its own, or what they are for while there is none, and a wide button to add one. */
function Group({ title, add, onAdd, empty, children }: { title: string; add: string; onAdd: () => void; empty: string; children: ReactNode[] }) {
  return (
    <section className="plans__group">
      <h2>{title}</h2>
      {children.length ? <ul className="settings__group plans__list">{children}</ul> : <p className="plans__hint">{empty}</p>}
      <button type="button" className="plans__add" onClick={onAdd}><Plus size={16} aria-hidden="true" />{add}</button>
    </section>
  );
}

/** Debts and records that come again, hidden for now (LENDING) */
function Lending({ categories }: { categories: Category[] }) {
  const { t } = useI18n();
  const openEditor = useEditor();
  const debts = useDebts();
  const repeats = useRepeats();
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const failed = [debts, repeats].find(({ error }) => error);
  const lent = categories.find(({ slug }) => slug === 'debtLent') ?? categories.find(({ slug }) => slug === 'debtExpense');
  if (!debts.data || !repeats.data) return failed ? <LoadError code={failed.error!} onRetry={failed.reload} /> : <Skeleton rows={3} />;
  return (
    <>
      <Group title={t('plans.debts')} add={t('plans.addDebt')} empty={t('plans.noDebts')} onAdd={() => openEditor({ type: 'expense', draft: { categoryId: lent?.id ?? null } })}>
        {debts.data.debts.map((debt) => <DebtRow key={`${debt.side}${debt.person}`} debt={debt} />)}
      </Group>
      <Group title={t('plans.repeats')} add={t('plans.addRepeat')} empty={t('plans.noRepeats')} onAdd={() => openEditor({ type: 'expense', draft: { every: 'month' } })}>
        {repeats.data.repeats.map((one) => <RepeatRow key={one.id} repeat={one} onOpen={() => setRepeat(one)} />)}
      </Group>
      {repeat && <RepeatEditor repeat={repeat} onClose={() => setRepeat(null)} />}
    </>
  );
}

/** What a person saves for, and how much categories may take in a month. */
export function Plans() {
  const { t } = useI18n();
  const { version, categories } = useData();
  const now = today();
  const goals = useGoals();
  const summary = useResource<Summary>(`/summary?view=month&period=${periodOf('month', now)}&today=${now}`, version);
  const [goal, setGoal] = useState<Goal | 'new' | null>(null);
  const [limit, setLimit] = useState<{ category?: Category } | null>(null);

  const list = categories.data?.categories;
  const failed = [goals, summary, categories].find(({ error }) => error);
  return (
    <div className="settings plans">
      <header className="page-head page-head--icon"><PageBack /><h1>{t('plans.title')}</h1></header>
      {goals.data && summary.data && list ? <>
        <Group title={t('goals.title')} add={t('goals.new')} empty={t('goals.none')} onAdd={() => setGoal('new')}>
          {goals.data.goals.map((one) => <GoalRow key={one.id} goal={one} onOpen={() => setGoal(one)} />)}
        </Group>
        <Group title={t('plans.limits')} add={t('plans.newLimit')} empty={t('plans.noLimits')} onAdd={() => setLimit({})}>
          {limitsOf(list, summary.data).map((one) => <LimitRow key={one.category.id} limit={one} onOpen={() => setLimit(one)} />)}
        </Group>
        {LENDING && <Lending categories={list} />}
      </> : failed ? <LoadError code={failed.error!} onRetry={failed.reload} /> : <Skeleton rows={6} />}
      {goal === 'new' ? <GoalEditor onClose={() => setGoal(null)} /> : goal && <GoalSheet goal={goal} onClose={() => setGoal(null)} />}
      {limit && <LimitEditor category={limit.category} onClose={() => setLimit(null)} />}
    </div>
  );
}
