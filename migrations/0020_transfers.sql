-- Money moved between two wallets of one person. It is neither income nor an expense, so it stays out of `transactions`.
-- Each side is kept like a record: `*_origin_*` is what was typed, `*_amount` is shown in the currency of the person, and `*_wallet_amount` is in that of a card that has its own.
-- A side whose card was removed has no wallet; the other one still counts.
CREATE TABLE transfers (
  id                   TEXT PRIMARY KEY,
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency             TEXT NOT NULL,
  from_wallet          TEXT,
  from_amount          INTEGER NOT NULL CHECK (from_amount > 0),
  from_origin_amount   INTEGER NOT NULL,
  from_origin_currency TEXT NOT NULL,
  from_wallet_amount   INTEGER,
  to_wallet            TEXT,
  to_amount            INTEGER NOT NULL CHECK (to_amount > 0),
  to_origin_amount     INTEGER NOT NULL,
  to_origin_currency   TEXT NOT NULL,
  to_wallet_amount     INTEGER,
  note                 TEXT NOT NULL DEFAULT '',
  note_search          TEXT NOT NULL DEFAULT '',
  date                 TEXT NOT NULL,
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL,
  CHECK (from_wallet <> to_wallet)
);
CREATE INDEX transfers_history ON transfers(user_id, date DESC, created_at DESC, id DESC);

-- Everything that moves the sum of a wallet: records, and both sides of transfers. Only for balances; income and expenses are read from `transactions`.
CREATE VIEW moves AS
SELECT user_id, wallet, type, amount, currency, wallet_amount, origin_amount, origin_currency, date, created_at, 1 AS is_record FROM transactions
UNION ALL
SELECT user_id, from_wallet, 'expense', from_amount, currency, from_wallet_amount, from_origin_amount, from_origin_currency, date, created_at, 0 FROM transfers WHERE from_wallet IS NOT NULL
UNION ALL
SELECT user_id, to_wallet, 'income', to_amount, currency, to_wallet_amount, to_origin_amount, to_origin_currency, date, created_at, 0 FROM transfers WHERE to_wallet IS NOT NULL;
