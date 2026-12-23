-- Money is counted apart: cash and cards. A record belongs to one wallet; everything written before counts as cash.
ALTER TABLE transactions ADD COLUMN wallet TEXT NOT NULL DEFAULT 'cash';

-- What a wallet holds is `amount` plus its records. `amount` is what the person set by hand, and may be below zero.
-- Like in records, the origin keeps the currency it was set in. A card is on the list once it has a row here; cash is always there.
CREATE TABLE wallets (
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL CHECK (kind IN ('cash', 'humo', 'uzcard', 'visa', 'uzum', 'mastercard')),
  name            TEXT NOT NULL DEFAULT '',
  amount          INTEGER NOT NULL DEFAULT 0,
  origin_amount   INTEGER NOT NULL DEFAULT 0,
  origin_currency TEXT NOT NULL,
  PRIMARY KEY (user_id, kind)
) WITHOUT ROWID;

-- Answers "how much is in each wallet, and which was used last" without reading the records themselves.
CREATE INDEX transactions_wallet ON transactions(user_id, currency, wallet, type, amount, created_at);
