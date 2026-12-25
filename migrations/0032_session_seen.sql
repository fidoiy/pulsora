-- When a device was last here, right to an hour. The admin counts only devices of the last 7 days: a browser that was cleared never signs out.
-- The last known time of the ones before is their beginning or last prolonging, 60 days before the end.
ALTER TABLE sessions ADD COLUMN seen_at INTEGER NOT NULL DEFAULT 0;
UPDATE sessions SET seen_at = MAX(created_at, expires_at - 5184000000);
