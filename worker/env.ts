import type { User } from '../shared/types';

export type AppEnv = {
  Bindings: { DB: D1Database; ASSETS: Fetcher; REGISTER_LIMIT: string; /** Letters one network may ask for in a day */ LETTER_LIMIT: string; MAIL_API: string; MAIL_FROM: string; /** A secret; without it no letters are sent */ RESEND_KEY?: string; /** A secret, our key for notifications as JSON; without it there are none */ VAPID_KEY?: string; /** Secrets, the client of Google for signing in with it; without them there is no button */ GOOGLE_ID?: string; GOOGLE_SECRET?: string };
  Variables: { user: User; tokenHash: string };
};
