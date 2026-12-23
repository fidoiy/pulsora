import { useState, type FormEvent } from 'react';
import { AVATAR_SHAPES, parseAvatar, randomAvatar } from '../../shared/avatars';
import { CATEGORY_COLORS } from '../../shared/categories';
import type { User } from '../../shared/types';
import { useI18n } from '../i18n';
import { errorCode } from '../lib/api';
import { Shape } from './shapes';
import { Button, FormError, Sheet, Swatch } from './ui';

/** The account in a circle: its picture, or the first letter of the name. */
export function Avatar({ user }: { user: Pick<User, 'name' | 'avatar'> }) {
  const picture = parseAvatar(user.avatar);
  if (!picture) return <span className="avatar" aria-hidden="true">{[...user.name][0]?.toUpperCase()}</span>;
  return <span key={user.avatar} className="avatar" data-color={picture.color} aria-hidden="true"><Shape name={picture.shape} /></span>;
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
                  onChange={() => setAvatar(`${picture?.shape ?? 'flower'}:${value}`)} />
              ))}
            </div>
          </fieldset>
          <fieldset className="choices">
            <legend>{t('avatar.shape')}</legend>
            <div className="icon-grid">
              <label className="icon-choice">
                <input type="radio" name="avatar-icon" aria-label={t('avatar.letter')} checked={!picture} onChange={() => setAvatar('')} />
                <span aria-hidden="true">{[...user.name][0]?.toUpperCase()}</span>
              </label>
              {AVATAR_SHAPES.map((value) => (
                <label key={value} className="icon-choice">
                  <input type="radio" name="avatar-icon" aria-label={t('avatar.option', { name: t(`shapes.${value}`) })} checked={picture?.shape === value} onChange={() => setAvatar(`${value}:${color}`)} />
                  <span><Shape name={value} /></span>
                </label>
              ))}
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
