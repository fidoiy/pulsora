-- Devices that asked for notifications. `endpoint` is the address the browser gave for them, `p256dh` and `auth` are the keys only that device can read with.
-- A device belongs to a session: signing out, a new password or the end of the session take it away too.
CREATE TABLE pushes (
  endpoint   TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session    TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  -- The time zone of the device: the evening is its evening
  zone       TEXT NOT NULL,
  -- The last day whose evening is done
  checked    TEXT NOT NULL DEFAULT '',
  -- The limits it was told of, such as "2026-12 <category>:near": each is told once a month when it is close, and once when it is over
  told       TEXT NOT NULL DEFAULT '',
  -- The last news it got (shared/news.ts)
  news       INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX pushes_user ON pushes(user_id);
CREATE INDEX pushes_session ON pushes(session);
