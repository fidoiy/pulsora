-- `name` is the first name from now on; what followed the first space becomes the last name.
ALTER TABLE users ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
UPDATE users SET last_name = trim(substr(name, instr(name, ' ') + 1)), name = substr(name, 1, instr(name, ' ') - 1) WHERE instr(name, ' ') > 1;
