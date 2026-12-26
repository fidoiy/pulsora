import { Minus, Pencil, Plus } from 'lucide-react';
import { Fragment, useState, type FormEvent } from 'react';
import { GOAL_ICONS, GOAL_PRESETS, shareOf, type GoalIcon, type GoalPreset } from '../../shared/goals';
import { amountToInput, currencyDecimals, parseAmount } from '../../shared/money';
import type { Goal } from '../../shared/types';
import { checkGoal } from '../../shared/validation';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { useData, useResource } from '../lib/data';
import { useFormat } from '../lib/format';
import { Fold } from './Cover';
import { CurrencySelect } from './CurrencySelect';
import { CategoryIcon } from './icons';
import { OwnIcon, Bar, OwnName, pictureOf, Row, useSave } from './Plans';
import { Amount, AmountInput, AskDelete, Button, FormError, Sheet, TrashButton } from './ui';

export const useGoals = () => useResource<{ goals: Goal[] }>('/goals', useData().version);

function GoalBar({ goal, plain }: { goal: Goal; /** Without the percent, which already stands above */ plain?: boolean }) {
  const { t } = useI18n();
  const percent = useFormat().percent(shareOf(goal));
  return <Bar share={goal.saved / goal.target} percent={plain ? undefined : percent} said={t('goals.share', { percent })} />;
}

export function GoalRow({ goal, onOpen }: { goal: Goal; onOpen: () => void }) {
  const { t } = useI18n();
  const format = useFormat();
  const { name, icon, saved, target, currency } = goal;
  return (
    <Row icon={<CategoryIcon category={pictureOf(icon)} />} title={name} onOpen={onOpen} bar={<GoalBar goal={goal} plain />} sum={format.percent(shareOf(goal))}
      sub={saved >= target ? t('goals.reached') : t('plans.left', { sum: format.brief(target - saved, currency) })} />
  );
}

/** One goal: first only how far it is, with two buttons; a press on one of them asks one question, how much. Its name and sum are behind the pencil. */
export function GoalSheet({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const format = useFormat();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [way, setWay] = useState<'in' | 'out' | null>(null);
  /** The last question, still seen while it folds away */
  const [asked, setAsked] = useState<'in' | 'out'>('in');
  const decimals = currencyDecimals(goal.currency);
  const [amount, setAmount] = useState('');
  const [rev] = useState(() => crypto.randomUUID());
  const { error, setError, busy, save } = useSave(onClose);
  if (editing) return <GoalEditor goal={goal} onClose={onClose} />;

  function submit(event: FormEvent) {
    event.preventDefault();
    const sum = parseAmount(amount, decimals);
    if (!sum) return setError({ code: 'amount_required', field: 'saved' });
    const checked = checkGoal({ ...goal, saved: goal.saved + (way === 'in' ? sum : -sum) });
    if (!checked.ok) return setError({ code: checked.error, field: checked.field });
    const reached = goal.saved < goal.target && checked.value.saved >= goal.target;
    void save(() => api(`/goals/${goal.id}`, { method: 'PUT', body: { ...checked.value, currency: goal.currency, rev, seen: goal.rev } }), t(reached ? 'goals.reached' : way === 'in' ? 'goals.added' : 'goals.taken'));
  }
  // What it will be is said before the press, so nobody has to guess what the button does.
  const typed = parseAmount(amount, decimals);
  const next = goal.saved + (way === 'in' ? typed ?? 0 : -(typed ?? 0));
  const choose = (one: 'in' | 'out' | null) => { setWay(one); if (one) setAsked(one); setAmount(''); setError(null); };
  const question = t(asked === 'out' ? 'goals.howMuchOut' : 'goals.howMuchIn');
  return (
    <Sheet title={goal.name} onClose={onClose} dock narrow action={!confirming && !way && <>
      <TrashButton label={t('common.delete')} disabled={busy} onClick={() => setConfirming(true)} />
      <button type="button" className="round-btn" aria-label={t('common.edit')} onClick={() => setEditing(true)}><Pencil size={20} aria-hidden="true" /></button>
    </>}>
      <form className="editor" noValidate onSubmit={submit}>
        <div className="editor__body">
          <Fold hidden={!way}>
            <div>
              <p className="wallet-label">{question}</p>
              <AmountInput key={asked} autoFocus label={question} describedBy="goal-next" currency={goal.currency} value={amount} error={error?.field === 'saved' ? errorText(error.code) : null} onChange={(value) => { setAmount(value); setError(null); }} />
              <p className="goal__next" id="goal-next">{typed && next >= 0 ? <Amount text={t('goals.next', { sum: format.moneyIn(next, goal.currency) })} /> : t('goals.hint')}</p>
            </div>
          </Fold>
          <Fold hidden={way !== null}>
            {/* The main sum large, all else in one line under it. */}
            <div className="goal">
              <strong><span className="sr-only">{t('goals.have')} </span><Amount text={format.moneyIn(goal.saved, goal.currency)} /></strong>
              <p><Amount text={`${t('plans.ofTotal', { sum: format.number(goal.target) })} · ${goal.saved >= goal.target ? t('goals.reached') : t('plans.left', { sum: format.number(goal.target - goal.saved) })}`} /></p>
              <GoalBar goal={goal} />
            </div>
          </Fold>
          <FormError>{error && error.field !== 'saved' ? errorText(error.code) : null}</FormError>
        </div>
        <footer className="editor__foot" data-asking={confirming || undefined}>
          {/* The keys keep one button from turning into another in the middle of its own click. */}
          {confirming ? (
            <AskDelete key="confirm" question={t('goals.confirmDelete')} busy={busy} onCancel={() => setConfirming(false)} onDelete={() => void save(() => api(`/goals/${goal.id}`, { method: 'DELETE' }), t('goals.deleted'))} />
          ) : way ? (
            <Fragment key="amount">
              <Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t(way === 'in' ? 'goals.add' : 'goals.take')}</Button>
              <Button variant="line" className="grow" disabled={busy} onClick={() => choose(null)}>{t('common.back')}</Button>
            </Fragment>
          ) : (
            <Fragment key="ways">
              <Button className="grow" onClick={() => choose('in')}><Plus size={16} aria-hidden="true" />{t('goals.add')}</Button>
              {goal.saved > 0 && <Button variant="line" className="grow" onClick={() => choose('out')}><Minus size={16} aria-hidden="true" />{t('goals.take')}</Button>}
            </Fragment>
          )}
        </footer>
      </form>
    </Sheet>
  );
}

/** What a goal is, how much it needs and in which currency. A new one is picked from the ready ones, or gets a name of its own. */
export function GoalEditor({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const format = useFormat();
  /** One of the ready goals, or null for one with its own name and picture */
  const [preset, setPreset] = useState<GoalPreset | null>(goal ? null : 'home');
  const [picture, setPicture] = useState<GoalIcon>(goal?.icon ?? GOAL_ICONS[0]);
  const [typed, setTyped] = useState(goal?.name ?? '');
  const [currency, setCurrency] = useState(goal?.currency ?? format.currency);
  const decimals = currencyDecimals(currency);
  const [target, setTarget] = useState(goal ? amountToInput(goal.target, decimals) : '');
  // The same for every try, so a try whose answer was lost never leaves a second goal.
  const [id] = useState(() => goal?.id ?? crypto.randomUUID());
  const [rev] = useState(() => crypto.randomUUID());
  const { error, setError, busy, save } = useSave(onClose);
  const fieldError = (field: string) => (error?.field === field ? errorText(error.code) : null);
  function submit(event: FormEvent) {
    event.preventDefault();
    const checked = checkGoal({ name: preset ? t(`goals.${preset}`) : typed, icon: preset ?? picture, target: parseAmount(target, decimals), saved: goal?.saved ?? 0 });
    if (!checked.ok) return setError({ code: checked.error, field: checked.field });
    void save(() => api(`/goals/${id}`, { method: 'PUT', body: { ...checked.value, currency, rev, seen: goal?.rev } }), t('goals.saved'));
  }
  return (
    <Sheet title={goal ? goal.name : t('goals.new')} onClose={onClose} dock narrow>
      <form className="editor" onSubmit={submit} noValidate>
        <div className="editor__body">
          {!goal && (
            <fieldset className="choices">
              <legend>{t('goals.what')}</legend>
              <div className="choices__grid">
                {[...Object.keys(GOAL_PRESETS) as GoalPreset[], null].map((one) => (
                  <label key={one} className="choice">
                    <input type="radio" name="goal" checked={preset === one} onChange={() => { setPreset(one); setError(null); }} />
                    <span className="choice__box">{one ? <CategoryIcon category={pictureOf(one)} small /> : <OwnIcon />}<span className="choice__name">{t(`goals.${one ?? 'own'}`)}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <Fold hidden={preset !== null}>
            <OwnName label={t('goals.name')} placeholder={t('goals.namePlaceholder')} name={typed} icons={GOAL_ICONS} picture={picture} error={fieldError('name')} onName={(value) => { setTyped(value); setError(null); }} onPicture={setPicture} />
          </Fold>
          <AmountInput label={t('goals.target')} currency={currency} value={target} error={fieldError('target')} onChange={setTarget} />
          {/* What is saved already stays what it is, so only an empty goal may change its currency. */}
          {!goal?.saved && <CurrencySelect value={currency} onChange={setCurrency} />}
          <FormError>{error && !['name', 'target'].includes(error.field ?? '') ? errorText(error.code) : null}</FormError>
        </div>
        <footer className="editor__foot"><Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('common.save')}</Button></footer>
      </form>
    </Sheet>
  );
}
