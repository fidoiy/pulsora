-- SQLite lowers only Latin letters, so the search needs notes already lowered by JavaScript.
ALTER TABLE transactions ADD COLUMN note_search TEXT NOT NULL DEFAULT '';
UPDATE transactions SET note_search = lower(note);
