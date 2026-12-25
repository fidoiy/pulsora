import { Check, Delete, Divide, Equal, Minus, Percent, Plus, X } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { useI18n } from '../i18n';

const icon = { size: 20, 'aria-hidden': true } as const;

/** The keys under the field of a sum, in the order of the calculator of a phone. The corner is "=" while there is something to count, and then "done". */
export function Calculator({ point, counting, onPress, onDone }: { /** Whether the currency has a fraction */ point: boolean; counting: boolean; onPress: (key: string) => void; onDone: () => void }) {
  const { t } = useI18n();
  // The focus stays in the field, so the keys of a computer go on working.
  const keep = (event: MouseEvent) => event.preventDefault();
  const key = (name: string, label?: string, drawing: ReactNode = name, kind?: 'sign' | 'edit') => (
    <button key={name} type="button" data-kind={kind} aria-label={label} onMouseDown={keep} onClick={() => onPress(name)}>{drawing}</button>
  );
  return (
    <div className="calculator" role="group" aria-label={t('calculator.title')}>
      {key('clear', t('calculator.clear'), 'C', 'edit')}
      {key('back', t('calculator.back'), <Delete {...icon} />, 'edit')}
      {key('%', t('calculator.percent'), <Percent {...icon} />, 'edit')}
      {key('/', t('calculator.divide'), <Divide {...icon} />, 'sign')}
      {['7', '8', '9'].map((digit) => key(digit))}
      {key('*', t('calculator.times'), <X {...icon} />, 'sign')}
      {['4', '5', '6'].map((digit) => key(digit))}
      {key('-', t('calculator.minus'), <Minus {...icon} />, 'sign')}
      {['1', '2', '3'].map((digit) => key(digit))}
      {key('+', t('calculator.plus'), <Plus {...icon} />, 'sign')}
      {key('000')}
      {key('0')}
      {point ? key('.', t('calculator.point')) : <span />}
      <button type="button" data-kind="done" aria-label={t(counting ? 'calculator.equals' : 'calculator.done')} onMouseDown={keep} onClick={onDone}>{counting ? <Equal {...icon} /> : <Check {...icon} />}</button>
    </div>
  );
}
