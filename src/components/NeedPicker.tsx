import { CircleAlert, CircleCheck, CircleDashed, Heart } from 'lucide-react';
import { NEEDS, type Need } from '../../shared/categories';
import { useI18n } from '../i18n';
import { Segmented } from './ui';

export const NEED_COLORS = { must: 'blue', need: 'teal', want: 'amber', none: 'slate' } as const;
const ICONS = { must: CircleAlert, need: CircleCheck, want: Heart, none: CircleDashed };

export function NeedIcon({ need }: { need: Need | 'none' }) {
  const Icon = ICONS[need];
  return <Icon className="need-icon" data-color={NEED_COLORS[need]} size={16} strokeWidth={2} aria-hidden="true" />;
}

/** Must, need or want, picked by hand. */
export function NeedPicker({ value, hidden, onChange }: { value: Need | null; hidden?: boolean; onChange: (value: Need) => void }) {
  const { t } = useI18n();
  return (
    <div className="need-pick" inert={hidden}>
      <span className="field__label" aria-hidden="true">{t('needs.label')}</span>
      <Segmented label={t('needs.label')} value={value} onChange={onChange} options={NEEDS.map((one) => ({ value: one, label: t(`needs.${one}`), icon: <NeedIcon need={one} /> }))} />
      <small>{t(value ? `needs.${value}Hint` : 'needs.pickHint')}</small>
    </div>
  );
}
