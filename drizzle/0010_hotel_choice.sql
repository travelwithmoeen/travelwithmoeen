-- T-37h (BR-31, BR-50, design section 5): the hotel choice of a saved quote. With hotel is 'with', No
-- hotel is 'none', and Hotel only is 'only'. Quotes saved before this column are With hotel. A Hotel
-- only quote keeps its days as the nights plus one. Running it again changes nothing.
-- npm run db:push gives the same column, with the same constraint name, from lib/db/schema.ts.
SET client_min_messages TO warning;
BEGIN;

ALTER TABLE quotes ADD COLUMN IF NOT EXISTS hotel_choice text NOT NULL DEFAULT 'with'
  CONSTRAINT quotes_hotel_choice_check CHECK (hotel_choice IN ('with', 'none', 'only'));

COMMIT;
