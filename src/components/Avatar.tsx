import { useState } from 'react';
import type { User } from '../../shared/types';

/** The photo of a person. Without one, and until it has loaded, an outline of a person. */
export function Avatar({ user }: { user: Pick<User, 'photo'> | null | undefined }) {
  const photo = user?.photo;
  const [broken, setBroken] = useState('');
  return (
    <span className="avatar" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="9.85" r="4.35" /><circle cx="12" cy="23.8" r="8.9" /></svg>
      {photo && photo !== broken && <img key={photo} src={`/api/photos/${photo}`} alt="" draggable={false} onError={() => setBroken(photo)} />}
    </span>
  );
}
