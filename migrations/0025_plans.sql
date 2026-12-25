-- Which version of a record or a transfer this is: a random id that comes with every change of it. A change made on top of an older version is refused,
-- so two devices never write over each other without a word. Empty: not changed since this began.
ALTER TABLE transactions ADD COLUMN rev TEXT NOT NULL DEFAULT '';
ALTER TABLE transfers ADD COLUMN rev TEXT NOT NULL DEFAULT '';

-- Debts are records of the four categories of debt. With whom, and until which day the money is to be given back; both may be left out.
-- What is left of a debt is never stored: shared/debts.ts counts it from these records.
ALTER TABLE transactions ADD COLUMN person TEXT NOT NULL DEFAULT '';
ALTER TABLE transactions ADD COLUMN due TEXT;

-- How much a category may take in a month, in the currency it was typed in. NULL: no limit.
ALTER TABLE categories ADD COLUMN limit_amount INTEGER CHECK (limit_amount > 0);
ALTER TABLE categories ADD COLUMN limit_currency TEXT;

-- Records that come again. They are only offered on their day: nothing is written until the person confirms.
-- `amount` is in `currency`, as it was typed. `day` is the day of the month it belongs to, so after 28 February comes 31 March.
CREATE TABLE repeats (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  currency    TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  note        TEXT NOT NULL DEFAULT '',
  wallet      TEXT NOT NULL DEFAULT 'cash',
  need        TEXT CHECK (need IN ('must', 'need', 'want')),
  every       TEXT NOT NULL CHECK (every IN ('week', 'month', 'year')),
  day         INTEGER NOT NULL,
  next        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX repeats_user ON repeats(user_id, next);
CREATE INDEX repeats_category ON repeats(category_id);
