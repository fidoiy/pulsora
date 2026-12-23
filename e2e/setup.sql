-- Fixed exchange rates that never go stale, so the tests do not depend on the site of the bank.
INSERT OR REPLACE INTO rates (id, data, fetched_at) VALUES (1,
  '{"uzs":{"UZS":1,"USD":12000,"EUR":13000,"RUB":150,"KZT":25,"KGS":140,"TRY":240,"GBP":15000,"CNY":1700,"AED":3300},"date":"2026-12-23"}',
  9999999999999);

-- Runs one after another come from one address and must not use up its sign-in attempts.
DELETE FROM attempts;

-- Nothing on the site makes an admin, so here an address that starts with "admin-" becomes one.
CREATE TRIGGER IF NOT EXISTS test_admin AFTER INSERT ON users WHEN NEW.email LIKE 'admin-%' BEGIN
  UPDATE users SET admin = 0 WHERE admin = 1;
  UPDATE users SET admin = 1 WHERE id = NEW.id;
END;
