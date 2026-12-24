import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from '../../shared/types';
import { api, errorCode, setCurrencyHandler, setSignedOutHandler } from './api';
import { dropEarly, rememberSignedIn, startEarly } from './early';

interface Session {
  /** undefined while we do not know yet */
  user: User | null | undefined;
  /** Error code when the session could not be checked at all */
  error: string | null;
  /** True after the server ended the session, so the sign-in page can explain why */
  expired: boolean;
  setUser: (user: User | null) => void;
  /** True right after registering, when the app offers to confirm the email once */
  joined: boolean;
  setJoined: (joined: boolean) => void;
  retry: () => void;
}

const SessionContext = createContext<Session | null>(null);

const askSession = () => api<{ user: User | null }>('/session');
// Asked before anything is drawn, together with the data of the page.
let opening: ReturnType<typeof askSession> | null = askSession();
opening.catch(() => {});
startEarly();

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [joined, setJoined] = useState(false);

  const setUser = useCallback((next: User | null) => {
    dropEarly();
    setExpired(false);
    setUserState(next);
  }, []);

  const retry = useCallback(() => {
    setError(null);
    const answer = opening ?? askSession();
    opening = null;
    answer.then(
      (data) => {
        if (!data.user) dropEarly();
        setUserState(data.user);
      },
      (reason) => setError(errorCode(reason)),
    );
  }, []);

  useEffect(() => {
    setSignedOutHandler(() => {
      setExpired(true);
      setUserState(null);
    });
    // Changed on another device: the sums already come in the new currency, so its name must change with them.
    setCurrencyHandler((currency) => setUserState((user) => (user && user.currency !== currency ? { ...user, currency } : user)));
    retry();
  }, [retry]);

  useEffect(() => { if (user !== undefined) rememberSignedIn(user !== null); }, [user]);

  const value = useMemo(() => ({ user, error, expired, setUser, joined, setJoined, retry }), [user, error, expired, setUser, joined, retry]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession needs SessionProvider');
  return value;
}
