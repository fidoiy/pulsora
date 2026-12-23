-- The owner is one person: the database itself refuses a second admin.
CREATE UNIQUE INDEX users_one_admin ON users(admin) WHERE admin = 1;
