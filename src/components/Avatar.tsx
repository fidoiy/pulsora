import { parseAvatar } from '../../shared/avatars';
import type { User } from '../../shared/types';
import { Shape } from './shapes';

/** The account of the person who uses the app. */
export const AccountIcon = () => (
  <span className="avatar avatar--own" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="9.85" r="4.35" /><circle cx="12" cy="23.8" r="8.9" /></svg>
  </span>
);

/** Somebody in the admin panel: a shape, or the first letter of the name, to tell people apart. */
export function Avatar({ user }: { user: Pick<User, 'name' | 'avatar'> }) {
  const picture = parseAvatar(user.avatar);
  if (!picture) return <span className="avatar" aria-hidden="true">{[...user.name][0]?.toUpperCase()}</span>;
  return <span className="avatar" data-color={picture.color} aria-hidden="true"><Shape name={picture.shape} /></span>;
}
