-- The last finished month a device was told of, such as "2026-11": its summary is offered once, on the first day of the next one
ALTER TABLE pushes ADD COLUMN month TEXT NOT NULL DEFAULT '';
