import {
  Wallet, Coins, PiggyBank, Banknote, CreditCard, HandCoins, CircleDollarSign, Landmark, Vault, Gem, ChartPie, TrendingUp, ChartColumn, ReceiptText,
  Calculator, BadgePercent, Scale, Target, BriefcaseBusiness, ShieldCheck, KeyRound, Trophy, Sprout, Rocket, Store, ShoppingBag, type LucideIcon,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AVATAR_ICONS, parseAvatar, randomAvatar, type AvatarIcon } from '../../shared/avatars';
import { CATEGORY_COLORS } from '../../shared/categories';
import type { User } from '../../shared/types';
import { useI18n } from '../i18n';
import { errorCode } from '../lib/api';
import { Button, FormError, Sheet, Swatch } from './ui';

export const PICTURES: Record<AvatarIcon, LucideIcon> = {
  wallet: Wallet, coins: Coins, piggy: PiggyBank, banknote: Banknote, card: CreditCard, handcoins: HandCoins, coin: CircleDollarSign, bank: Landmark, vault: Vault, gem: Gem, chart: ChartPie, growth: TrendingUp, bars: ChartColumn, receipt: ReceiptText,
  calculator: Calculator, percent: BadgePercent, scale: Scale, target: Target, briefcase: BriefcaseBusiness, safe: ShieldCheck, key: KeyRound, trophy: Trophy, sprout: Sprout, rocket: Rocket, store: Store, bag: ShoppingBag,
};

/** The account in a circle: its picture, or the first letter of the name. */
export function Avatar({ user }: { user: Pick<User, 'name' | 'avatar'> }) {
  const picture = parseAvatar(user.avatar);
  if (!picture) return <span className="avatar" aria-hidden="true">{[...user.name][0]?.toUpperCase()}</span>;
  const Icon = PICTURES[picture.icon];
  return <span key={user.avatar} className="avatar" data-color={picture.color} aria-hidden="true"><Icon strokeWidth={1.75} /></span>;
}

/** Picks the picture and its colour, by hand or at random. */
export function EditAvatar({ user, onSave, onClose }: { user: User; onSave: (avatar: string) => Promise<void>; onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const [avatar, setAvatar] = useState(user.avatar);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picture = parseAvatar(avatar);
  const color = picture?.color ?? 'sky';

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (avatar === user.avatar) return onClose();
    setBusy(true);
    setError(null);
    try {
      await onSave(avatar);
      onClose();
    } catch (reason) {
      setError(errorCode(reason));
      setBusy(false);
    }
  }

  return (
    <Sheet title={t('avatar.title')} onClose={onClose} dock>
      <form className="editor" onSubmit={save} noValidate>
        <div className="editor__body">
          <div className="avatar-preview">
            <Avatar user={{ name: user.name, avatar }} />
            <Button variant="line" onClick={() => setAvatar(randomAvatar(avatar))}>{t('avatar.random')}</Button>
          </div>
          <fieldset className="choices">
            <legend>{t('categoryPage.color')}</legend>
            <div className="swatches">
              {CATEGORY_COLORS.map((value) => (
                <Swatch key={value} name="avatar-color" color={value} label={t(`colors.${value}`)} checked={picture?.color === value}
                  onChange={() => setAvatar(`${picture?.icon ?? 'wallet'}:${value}`)} />
              ))}
            </div>
          </fieldset>
          <fieldset className="choices">
            <legend>{t('categoryPage.icon')}</legend>
            <div className="icon-grid">
              <label className="icon-choice">
                <input type="radio" name="avatar-icon" aria-label={t('avatar.letter')} checked={!picture} onChange={() => setAvatar('')} />
                <span aria-hidden="true">{[...user.name][0]?.toUpperCase()}</span>
              </label>
              {AVATAR_ICONS.map((value) => {
                const Icon = PICTURES[value];
                return (
                  <label key={value} className="icon-choice">
                    <input type="radio" name="avatar-icon" aria-label={t('categoryPage.iconOption', { name: value })} checked={picture?.icon === value} onChange={() => setAvatar(`${value}:${color}`)} />
                    <span><Icon size={20} strokeWidth={1.75} aria-hidden="true" /></span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <FormError>{error ? errorText(error) : null}</FormError>
        </div>
        <footer className="editor__foot">
          <Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('common.save')}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
