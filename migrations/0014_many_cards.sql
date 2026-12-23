-- A person may have several cards of one kind: `id` is the kind, and from the second card on also its number ("humo", "humo-2").
-- `transactions.wallet` holds the same id, so nothing changes there. The worker checks which ids there may be.
CREATE TABLE wallets_new (
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id              TEXT NOT NULL,
  name            TEXT NOT NULL DEFAULT '',
  amount          INTEGER NOT NULL DEFAULT 0,
  origin_amount   INTEGER NOT NULL DEFAULT 0,
  origin_currency TEXT NOT NULL,
  currency        TEXT,
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;
INSERT INTO wallets_new (user_id, id, name, amount, origin_amount, origin_currency, currency)
SELECT user_id, kind, name, amount, origin_amount, origin_currency, currency FROM wallets;
DROP TABLE wallets;
ALTER TABLE wallets_new RENAME TO wallets;
