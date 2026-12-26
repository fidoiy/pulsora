-- Ids of records and transfers that were deleted, so that one sent again after a lost answer does not come back.
-- Only a random id and the time: nothing says whose it was or what was in it. Kept for 30 days (worker/deleted.ts).
CREATE TABLE deleted (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX deleted_at ON deleted(at);
-- 1 when the admin has had a notification about this failure. Those from before are left alone.
ALTER TABLE errors ADD COLUMN told INTEGER NOT NULL DEFAULT 0;
UPDATE errors SET told = 1;
