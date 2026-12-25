-- 1: the category was made in the window of a new limit. It is offered for new records only while it has a limit,
-- until the person makes one of the same name in the list of categories: that one is then theirs like any other.
ALTER TABLE categories ADD COLUMN for_limit INTEGER NOT NULL DEFAULT 0;
