-- UZS amounts now have two decimal places, so they are stored in tiyin: 5000 UZS -> 500000.
UPDATE transactions SET amount = amount * 100 WHERE currency = 'UZS';
