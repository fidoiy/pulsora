-- 'must', 'need' or 'want', chosen by hand for one expense. NULL: as its category.
ALTER TABLE transactions ADD COLUMN need TEXT CHECK (need IN ('must', 'need', 'want'));
