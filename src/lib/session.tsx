import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from '../../shared/types';
import { api, errorCode, setCurrencyHandler, setSignedOutHandler } from './api';

interface Session {
  /** undefined while we do not know yet */
  user: User | null | undefined;
  /** Error code when the session could not be checked at all */
  error: string | null;
  /** True after the server ended the session, so the sign-in page can explain why */
  expired: boolean;
  setUser: (user: User | null) => void;
  /** A new recovery code, until the person has seen it. It is never stored. */
  code: string | null;
  setCode: (code: string | null) => void;
  retry: () => void;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [code, setCode] = useState<string | null>(null);

  const setUser = useCallback((next: User | null) => {
    setExpired(false);
    setUserState(next);
    if (!next) setCode(null);
  }, []);

  const retry = useCallback(() => {
    setError(null);
    api<{ user: User | null }>('/session').then(
      (data) => setUserState(data.user),
      (reason) => setError(errorCode(reason)),
    );
  }, []);

  useEffect(() => {
    setSignedOutHandler(() => {
      setExpired(true);
      setCode(null);
      setUserState(null);
    });
    // Changed on another device: the sums already come in the new currency, so its name must change with them.
    setCurrencyHandler((currency) => setUserState((user) => (user && user.currency !== currency ? { ...user, currency } : user)));
    retry();
  }, [retry]);

  const value = useMemo(() => ({ user, error, expired, setUser, code, setCode, retry }), [user, error, expired, setUser, code, retry]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession needs SessionProvider');
  return value;
}
