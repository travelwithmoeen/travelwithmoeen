-- T-70 (design section 19): every table and column of Phase 2, added whole. T-70 uses day_plans.drive_hours,
-- day_plan_stops, and pricing_rules.comfort_hours. T-71 uses tours.style and quote_packages.style, and
-- T-72 uses place_air_fares. Nothing here changes a price: a day starts with 0 drive hours and no stops,
-- the comfort limit starts at 8 hours, and no tour, package, or place has a style or an air fare.
-- Running it again changes nothing.
-- npm run db:push gives the same columns and tables, with the same constraint names, from lib/db/schema.ts.
SET client_min_messages TO warning;
BEGIN;

ALTER TABLE day_plans ADD COLUMN IF NOT EXISTS drive_hours numeric(3,1) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS day_plan_stops (
  id serial PRIMARY KEY,
  day_plan_id integer NOT NULL,
  position integer NOT NULL,
  name text NOT NULL,
  hours numeric(3,1) NOT NULL DEFAULT 0,
  extra boolean NOT NULL DEFAULT false,
  CONSTRAINT day_plan_stops_day_plan_id_day_plans_id_fk FOREIGN KEY (day_plan_id) REFERENCES day_plans (id) ON DELETE CASCADE,
  CONSTRAINT day_plan_stops_hours_check CHECK (hours >= 0 AND hours <= 16 AND (hours * 2) = round(hours * 2))
);
CREATE INDEX IF NOT EXISTS day_plan_stops_day_position_idx ON day_plan_stops (day_plan_id, position);

ALTER TABLE pricing_rules ADD COLUMN IF NOT EXISTS comfort_hours numeric(3,1) NOT NULL DEFAULT 8;

ALTER TABLE tours ADD COLUMN IF NOT EXISTS style text
  CONSTRAINT tours_style_check CHECK (style IS NULL OR style IN ('Comfort', 'Luxury', 'Adventure', 'Exploration'));

ALTER TABLE quote_packages ADD COLUMN IF NOT EXISTS style text
  CONSTRAINT quote_packages_style_check CHECK (style IS NULL OR style IN ('Comfort', 'Luxury', 'Adventure', 'Exploration'));

CREATE TABLE IF NOT EXISTS place_air_fares (
  place text PRIMARY KEY,
  fare integer NOT NULL
);

COMMIT;
