import type { User } from '../shared/types';

export type AppEnv = {
  Bindings: { DB: D1Database; ASSETS: Fetcher; REGISTER_LIMIT: string; MAIL_API: string; MAIL_FROM: string; /** A secret; without it no letters are sent */ RESEND_KEY?: string };
  Variables: { user: User; tokenHash: string };
};
