-- All records of a person are shown in one currency. `amount` and `currency` hold what is shown; the origin holds
-- what was typed. A change of currency always converts from the origin, so going back gives the exact amounts.
ALTER TABLE transactions ADD COLUMN origin_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN origin_currency TEXT NOT NULL DEFAULT '';
UPDATE transactions SET origin_amount = amount, origin_currency = currency;

-- Until now a change of currency hid the records instead of converting them: bring them back into view.
UPDATE users SET currency = COALESCE(
  (SELECT currency FROM transactions WHERE user_id = users.id ORDER BY created_at DESC LIMIT 1), currency);

-- The last exchange rates received, for the times when the source does not answer.
CREATE TABLE rates (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  data       TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
