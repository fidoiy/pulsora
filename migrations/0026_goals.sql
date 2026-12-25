-- What a person saves for. `saved` is only a mark of how much is put aside: the money itself stays in the wallets, so a goal never changes a balance.
-- Both sums are in `currency`, as they were typed. `rev` is the version, as in transactions.
CREATE TABLE goals (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  icon       TEXT NOT NULL,
  target     INTEGER NOT NULL CHECK (target > 0),
  saved      INTEGER NOT NULL DEFAULT 0 CHECK (saved >= 0),
  currency   TEXT NOT NULL,
  rev        TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX goals_user ON goals(user_id, created_at);
