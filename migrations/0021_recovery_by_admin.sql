-- A forgotten password: the admin makes a code that works once, until this time. The codes people kept since registration stop working.
ALTER TABLE users ADD COLUMN recovery_until INTEGER NOT NULL DEFAULT 0;
UPDATE users SET recovery_hash = '';
