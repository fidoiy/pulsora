-- A hash of the code that replaces a forgotten password. Empty until a code is made; the code itself is never stored.
ALTER TABLE users ADD COLUMN recovery_hash TEXT NOT NULL DEFAULT '';
