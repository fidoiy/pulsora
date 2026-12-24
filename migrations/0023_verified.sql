-- The email of an account can be confirmed with a code sent to it. `verified_at` is 0 until then.
-- Of the code only a hash is kept, until the time in `verify_until`; it works once.
ALTER TABLE users ADD COLUMN verified_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN verify_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN verify_until INTEGER NOT NULL DEFAULT 0;
