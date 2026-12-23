-- Who may open the monitoring page. Set only by hand, straight in the database: no address of the site can change it.
ALTER TABLE users ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;
-- When the person last used the app, to the hour. Only for the totals on the monitoring page.
ALTER TABLE users ADD COLUMN seen_at INTEGER NOT NULL DEFAULT 0;
UPDATE users SET seen_at = MAX(created_at, COALESCE((SELECT MAX(created_at) FROM sessions WHERE user_id = users.id), 0));

-- 1 while the key is over its limit
ALTER TABLE attempts ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;

-- What went wrong on the server: where and why, never who.
CREATE TABLE errors (
  id      INTEGER PRIMARY KEY,
  at      INTEGER NOT NULL,
  place   TEXT NOT NULL,
  message TEXT NOT NULL
);
CREATE INDEX errors_at ON errors(at);
CREATE INDEX transactions_created ON transactions(created_at);
