-- Everybody gets the new category Debt, in expenses and in income, just before Other. Who already made one of their own keeps only that.
INSERT INTO categories (id, user_id, type, slug, icon, color, position, created_at)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(6))),
  users.id, new.type, new.slug, 'handshake', new.color, new.position, users.created_at - 1
FROM users, (
  SELECT 'expense' AS type, 'debtExpense' AS slug, 'blue' AS color, 9 AS position
  UNION ALL SELECT 'income', 'debtIncome', 'amber', 15
) AS new
WHERE NOT EXISTS (
  SELECT 1 FROM categories WHERE user_id = users.id AND type = new.type AND lower(name) IN ('debt', 'debts', 'qarz', 'долг', 'Долг', 'долги', 'Долги')
);
