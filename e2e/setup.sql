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

-- Time cannot be hurried, so for an address that starts with "late-" sessions and one-time codes are over as soon as they begin.
CREATE TRIGGER IF NOT EXISTS test_late_session AFTER INSERT ON sessions WHEN (SELECT email FROM users WHERE id = NEW.user_id) LIKE 'late-%' BEGIN
  UPDATE sessions SET expires_at = NEW.created_at - 1 WHERE token_hash = NEW.token_hash;
END;
CREATE TRIGGER IF NOT EXISTS test_late_code AFTER UPDATE OF recovery_until ON users WHEN NEW.email LIKE 'late-%' AND NEW.recovery_until > 1 BEGIN
  UPDATE users SET recovery_until = 1 WHERE id = NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS test_slow_verify AFTER UPDATE OF verify_until ON users WHEN NEW.email LIKE 'slow-%' AND NEW.verify_until > 1 BEGIN
  UPDATE users SET verify_until = 1 WHERE id = NEW.id;
END;

-- Most tests are not about confirming, so their accounts are confirmed as soon as they are made. "new-" is a real new account, "old-" one made before codes.
CREATE TRIGGER IF NOT EXISTS test_trusted AFTER INSERT ON users WHEN NEW.email NOT LIKE 'new-%' BEGIN
  UPDATE users SET must_verify = 0, verified_at = CASE WHEN NEW.email LIKE 'old-%' OR NEW.email LIKE 'slow-%' OR NEW.email LIKE 'bounce-%' THEN 0 ELSE 1 END WHERE id = NEW.id;
END;

-- For an address that starts with "away-" a session begins as if the device was last here 8 days ago.
CREATE TRIGGER IF NOT EXISTS test_away_session AFTER INSERT ON sessions WHEN (SELECT email FROM users WHERE id = NEW.user_id) LIKE 'away-%' BEGIN
  UPDATE sessions SET seen_at = NEW.created_at - 691200000 WHERE token_hash = NEW.token_hash;
END;
