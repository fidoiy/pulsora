-- The photo of an account: a small square JPEG made in the browser. A person has one or none; without it an outline of a person is shown.
-- `version` is random and changes with every photo, so the address of a photo cannot be guessed and a browser may keep it.
-- The shapes in `users.avatar` are not shown any more. The column stays, because the version before this one still reads it while this one is being published.
CREATE TABLE photos (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version TEXT NOT NULL UNIQUE,
  data    BLOB NOT NULL
);
