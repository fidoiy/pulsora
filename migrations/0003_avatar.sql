-- The picture of an account: "icon:color" from shared/avatars.ts. Empty means the first letter of the name.
ALTER TABLE users ADD COLUMN avatar TEXT NOT NULL DEFAULT '';
