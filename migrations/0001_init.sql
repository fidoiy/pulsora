CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  salt          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'UZS',
  locale        TEXT NOT NULL DEFAULT 'en',
  created_at    INTEGER NOT NULL
);

-- Only a hash of the session token is stored: a leaked database cannot be used to sign in.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

-- Built-in categories carry a slug and an empty name, so the interface can translate them.
-- Once a person renames one, the name wins.
CREATE TABLE categories (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  slug       TEXT,
  name       TEXT NOT NULL DEFAULT '',
  icon       TEXT NOT NULL,
  color      TEXT NOT NULL,
  position   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX categories_user ON categories(user_id, type, position);
CREATE UNIQUE INDEX categories_name ON categories(user_id, type, lower(name)) WHERE name <> '';

-- amount is a whole number of the currency's smallest unit shown in the app (see shared/money.ts),
-- so sums are exact. date is the calendar day the person chose, free of time zones.
CREATE TABLE transactions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  currency    TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  note        TEXT NOT NULL DEFAULT '',
  date        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX transactions_history ON transactions(user_id, date DESC, created_at DESC, id DESC);
CREATE INDEX transactions_stats ON transactions(user_id, currency, date, type, category_id, amount);
CREATE INDEX transactions_category ON transactions(category_id);

CREATE TABLE attempts (
  key      TEXT PRIMARY KEY,
  count    INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX attempts_reset ON attempts(reset_at);
