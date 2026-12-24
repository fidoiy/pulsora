import type { User } from '../shared/types';

export type AppEnv = {
  Bindings: { DB: D1Database; ASSETS: Fetcher; REGISTER_LIMIT: string };
  Variables: { user: User; tokenHash: string };
};
