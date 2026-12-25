-- New accounts that nobody has confirmed: every hour those older than a day are deleted, without reading all the others.
CREATE INDEX users_unconfirmed ON users(created_at) WHERE must_verify = 1 AND verified_at = 0;
