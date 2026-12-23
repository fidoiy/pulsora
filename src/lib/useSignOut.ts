import { useState } from 'react';
import { api, errorCode } from './api';
import { useSession } from './session';

export function useSignOut() {
  const { setUser } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      await api('/auth/logout', { method: 'POST' });
      setUser(null);
    } catch (reason) {
      setError(errorCode(reason));
      setBusy(false);
    }
  }
  return { busy, error, signOut };
}
