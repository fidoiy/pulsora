-- Income gets three more categories, so that its choices fill three rows of three with the debt as the last one. New accounts get them from shared/categories.ts.
-- Whoever already has a category of such a name keeps only their own.
UPDATE categories SET position = CASE slug WHEN 'debtIncome' THEN 510 WHEN 'debtReturned' THEN 511 ELSE 512 END
WHERE type = 'income' AND slug IN ('debtIncome', 'debtReturned', 'otherIncome');

WITH more(slug, icon, color, position, en, ru, uz) AS (VALUES
  ('rent', 'home', 'sky', 500, 'Rent', 'Аренда', 'Ijara'),
  ('sales', 'bag', 'lime', 501, 'Sales', 'Продажи', 'Sotuv'),
  ('cashback', 'coins', 'amber', 502, 'Cashback', 'Кешбэк', 'Keşbek')
)
INSERT INTO categories (id, user_id, type, slug, icon, color, position, created_at)
SELECT lower(hex(randomblob(16))), users.id, 'income', more.slug, more.icon, more.color, more.position, unixepoch() * 1000
FROM users CROSS JOIN more
WHERE NOT EXISTS (SELECT 1 FROM categories c WHERE c.user_id = users.id AND c.type = 'income' AND (c.slug = more.slug OR c.name IN (more.en, more.ru, more.uz)));
