-- When wallets.date was chosen, in milliseconds. Only income added after that may move the day a card shows.
ALTER TABLE wallets ADD COLUMN date_set_at INTEGER NOT NULL DEFAULT 0;
UPDATE wallets SET date_set_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE date IS NOT NULL;
