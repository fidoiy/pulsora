import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { User } from '../../shared/types';
import { errorCode, setCurrencyHandler, setSignedOutHandler } from './api';
import * as device from './device';
import { dropEarly, rememberSignedIn, startEarly } from './early';
import { endPush } from './push';
import { ask } from './request';

interface Session {
  /** undefined while we do not know yet */
  user: User | null | undefined;
  /** Error code when the session could not be checked at all */
  error: string | null;
  /** True after the server ended the session, so the sign-in page can explain why */
  expired: boolean;
  setUser: (user: User | null) => void;
  /** Whether the server can sign people in with Google */
  google: boolean;
  /** True right after registering, when the code is sent without asking */
  joined: boolean;
  setJoined: (joined: boolean) => void;
  retry: () => void;
}

const SessionContext = createContext<Session | null>(null);

/** On a device that can answer itself, a server that is silent for so long is not waited for. */
const PATIENCE = 5_000;
/** A session that could not be checked is asked for again by itself. */
const AGAIN = 5_000;
const askSession = async () => ask<{ user: User | null; google?: boolean }>('/session', {}, (await device.isKept()) ? PATIENCE : 0);
// Asked before anything is drawn, together with the data of the page.
let opening: ReturnType<typeof askSession> | null = askSession();
opening.catch(() => {});
startEarly();

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [joined, setJoined] = useState(false);
  const [google, setGoogle] = useState(false);

  const setUser = useCallback((next: User | null) => {
    dropEarly();
    setExpired(false);
    setUserState(next);
    void (next ? device.claim(next) : device.forget());
    if (!next) void endPush();
  }, []);

  const timer = useRef<number>(undefined);
  const retry = useCallback(() => {
    window.clearTimeout(timer.current);
    const answer = opening ?? askSession();
    opening = null;
    answer.then(
      (data) => {
        if (!data.user) dropEarly();
        setUserState(data.user);
        setGoogle(data.google === true);
        void (data.user ? device.claim(data.user) : device.signedOut());
      },
      async (reason) => {
        // Without the internet the app opens for the person whose copy is here.
        const kept = errorCode(reason) === 'network' ? await device.keptUser() : null;
        if (!kept) {
          setError(errorCode(reason));
          timer.current = window.setTimeout(retry, AGAIN);
          return;
        }
        device.lost();
        setUserState(kept);
      },
    );
  }, []);

  useEffect(() => {
    const end = () => {
      setExpired(true);
      setUserState(null);
      void device.signedOut();
    };
    setSignedOutHandler(end);
    // The connection is back: the person may have changed something, or been signed out, meanwhile.
    device.setSessionHandler((user) => {
      if (!user) return end();
      setUserState(user);
      void device.claim(user);
    });
    // Changed on another device: the sums already come in the new currency, so its name must change with them.
    setCurrencyHandler((currency) => setUserState((user) => (user && user.currency !== currency ? { ...user, currency } : user)));
    retry();
  }, [retry]);

  useEffect(() => { if (user !== undefined) rememberSignedIn(user !== null && !user.locked); }, [user]);

  const value = useMemo(() => ({ user, error, expired, setUser, google, joined, setJoined, retry }), [user, error, expired, setUser, google, joined, retry]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession needs SessionProvider');
  return value;
}
