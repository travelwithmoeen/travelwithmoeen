-- T-73 (design section 20): every table and column of Phase 3, added whole. T-73 uses season_plans and the new
-- quotes columns. T-74 to T-79 use pricing_rules.petrol_per_liter and diesel_per_liter, vehicle_fuel, route_km,
-- guide_rates, day_plan_stops.ticket, guest_quote_saves, and quotes.flights. Nothing here changes a price: the four
-- starting seasons have no margin, the fuel prices, routes, guide prices, and tickets start empty or at 0, and
-- the two starting vehicle_fuel rows are not read until T-74.
-- Each quote that has no code gets one here: TWM- and 6 characters from the same alphabet as lib/quote-code.ts,
-- drawn again when the code is taken. Running it again changes nothing.
-- npm run db:push gives the same columns and tables, with the same constraint and index names, from lib/db/schema.ts.
SET client_min_messages TO warning;
BEGIN;

CREATE TABLE IF NOT EXISTS season_plans (
  id serial PRIMARY KEY,
  name text NOT NULL,
  from_month integer NOT NULL,
  from_day integer NOT NULL,
  to_month integer NOT NULL,
  to_day integer NOT NULL,
  margin integer,
  sort_order integer NOT NULL DEFAULT 0,
  CONSTRAINT season_plans_name_unique UNIQUE (name),
  CONSTRAINT season_plans_margin_check CHECK (margin IS NULL OR (margin >= 0 AND margin <= 100)),
  CONSTRAINT season_plans_dates_check CHECK (from_month BETWEEN 1 AND 12 AND to_month BETWEEN 1 AND 12 AND from_day BETWEEN 1 AND 31 AND to_day BETWEEN 1 AND 31)
);

-- BR-139: the four starting seasons, each with no margin of its own. Added only when the table has no season.
INSERT INTO season_plans (name, from_month, from_day, to_month, to_day, margin, sort_order)
SELECT name, from_month, from_day, to_month, to_day, NULL, sort_order
FROM (VALUES
  ('Blossom', 4, 1, 4, 30, 1),
  ('Summer', 5, 1, 9, 30, 2),
  ('Autumn', 10, 10, 11, 30, 3),
  ('Winter', 12, 1, 3, 30, 4)
) AS starting (name, from_month, from_day, to_month, to_day, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM season_plans);

ALTER TABLE quotes ADD COLUMN IF NOT EXISTS travel_date date;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS season_name text;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'office'
  CONSTRAINT quotes_source_check CHECK (source IN ('office', 'guest'));
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS flights text NOT NULL DEFAULT '';

-- BR-144: each existing quote gets its own code. A draw that is taken is drawn again.
DO $$
DECLARE
  quote_row record;
  candidate text;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
BEGIN
  FOR quote_row IN SELECT id FROM quotes WHERE code IS NULL ORDER BY id LOOP
    LOOP
      candidate := 'TWM-' || (
        SELECT string_agg(substr(alphabet, 1 + floor(random() * 32)::integer, 1), '')
        FROM generate_series(1, 6)
      );
      EXIT WHEN NOT EXISTS (SELECT 1 FROM quotes WHERE code = candidate);
    END LOOP;
    UPDATE quotes SET code = candidate WHERE id = quote_row.id;
  END LOOP;
END $$;

ALTER TABLE quotes ALTER COLUMN code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS quotes_code_idx ON quotes (code);

ALTER TABLE pricing_rules ADD COLUMN IF NOT EXISTS petrol_per_liter integer;
ALTER TABLE pricing_rules ADD COLUMN IF NOT EXISTS diesel_per_liter integer;

CREATE TABLE IF NOT EXISTS vehicle_fuel (
  vehicle text PRIMARY KEY,
  fuel text NOT NULL,
  km_per_liter numeric(3,1) NOT NULL,
  CONSTRAINT vehicle_fuel_fuel_check CHECK (fuel IN ('petrol', 'diesel'))
);

-- The key is vehicleKey() in lib/quote.ts, so Prado and Parado are one vehicle.
INSERT INTO vehicle_fuel (vehicle, fuel, km_per_liter)
VALUES ('gli car', 'petrol', 14), ('prado', 'diesel', 5)
ON CONFLICT (vehicle) DO NOTHING;

CREATE TABLE IF NOT EXISTS route_km (
  place text NOT NULL,
  start_city text NOT NULL,
  mode text NOT NULL,
  out_and_back integer NOT NULL,
  per_middle_day integer NOT NULL DEFAULT 0,
  CONSTRAINT route_km_place_start_city_mode_pk PRIMARY KEY (place, start_city, mode)
);

CREATE TABLE IF NOT EXISTS guide_rates (
  place text PRIMARY KEY,
  per_day integer NOT NULL
);

ALTER TABLE day_plan_stops ADD COLUMN IF NOT EXISTS ticket integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS guest_quote_saves (
  address_hash text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guest_quote_saves_address_saved_idx ON guest_quote_saves (address_hash, saved_at);

COMMIT;
