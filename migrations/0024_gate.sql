-- A new account opens only after its email is confirmed. The accounts made before this are not closed: they are only asked to confirm.
ALTER TABLE users ADD COLUMN must_verify INTEGER NOT NULL DEFAULT 0;
