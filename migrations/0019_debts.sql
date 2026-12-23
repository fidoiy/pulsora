-- Debt becomes two categories on each side: "I borrowed" and "Repaid to me" in income, "I repaid" and "I lent" in expenses.
-- The old ones stay with their records and only get the new look, unless the person chose one of their own.
UPDATE categories SET color = 'coral', icon = 'handcoins' WHERE slug = 'debtIncome' AND color = 'amber' AND icon = 'handshake';
UPDATE categories SET color = 'teal' WHERE slug = 'debtExpense' AND color = 'blue' AND icon = 'handshake';
-- The new one stands right after the old one and before Other, which may have the same position and only a later time.
UPDATE categories SET created_at = created_at - 1 WHERE slug IN ('debtIncome', 'debtExpense');
INSERT INTO categories (id, user_id, type, slug, icon, color, position, created_at, need)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(6))),
  old.user_id, old.type, new.slug, new.icon, new.color, old.position, old.created_at + 1, new.need
FROM categories AS old JOIN (
  SELECT 'debtIncome' AS after, 'debtReturned' AS slug, 'handshake' AS icon, 'lime' AS color, NULL AS need
  UNION ALL SELECT 'debtExpense', 'debtLent', 'handcoins', 'amber', 'want'
) AS new ON new.after = old.slug;
