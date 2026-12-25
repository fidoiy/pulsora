-- The kind of the device and its browser, like "iPhone • Safari", so a person knows their devices in the list and can sign out of one.
-- Empty until the device comes again.
ALTER TABLE sessions ADD COLUMN device TEXT NOT NULL DEFAULT '';
