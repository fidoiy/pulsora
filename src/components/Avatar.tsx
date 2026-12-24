import { UserRound } from 'lucide-react';
import { useState } from 'react';
import type { User } from '../../shared/types';

/** The photo of a person. Without one, and until it has loaded, an outline of a person. */
export function Avatar({ user }: { user: Pick<User, 'photo'> | null | undefined }) {
  const photo = user?.photo;
  const [broken, setBroken] = useState('');
  return (
    <span className="avatar" aria-hidden="true">
      <UserRound />
      {photo && photo !== broken && <img key={photo} src={`/api/photos/${photo}`} alt="" draggable={false} onError={() => setBroken(photo)} />}
    </span>
  );
}
