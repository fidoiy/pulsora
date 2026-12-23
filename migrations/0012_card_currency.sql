-- A card may count in a currency of its own; NULL follows the currency of the person.
-- With one, `origin_amount` is in it, and `amount` is the same sum in the currency of the person at the rate of that day.
ALTER TABLE wallets ADD COLUMN currency TEXT;

-- What a record took from such a card or added to it, in the currency of the card. Fixed when it is written, so new rates never move the balance of the card.
ALTER TABLE transactions ADD COLUMN wallet_amount INTEGER;
