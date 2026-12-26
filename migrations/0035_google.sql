-- The number Google gives a person (`sub`), for signing in with Google (worker/google.ts); empty without it. An account made that way has an empty `password_hash` until its owner sets a password.
ALTER TABLE users ADD COLUMN google_id TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX users_google ON users(google_id) WHERE google_id <> '';
