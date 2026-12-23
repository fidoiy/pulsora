-- How much an expense is needed: 'must', 'need' or 'want'. NULL is not sorted yet; income has none.
ALTER TABLE categories ADD COLUMN need TEXT CHECK (need IN ('must', 'need', 'want'));
UPDATE categories SET need = CASE
  WHEN slug IN ('home', 'bills', 'health', 'debtExpense') OR lower(name) IN ('debt', 'debts', 'qarz', 'долг', 'Долг', 'долги', 'Долги') THEN 'must'
  WHEN slug IN ('food', 'transport', 'education') THEN 'need'
  WHEN slug IN ('cafe', 'shopping', 'fun', 'otherExpense') THEN 'want'
END
WHERE type = 'expense';
