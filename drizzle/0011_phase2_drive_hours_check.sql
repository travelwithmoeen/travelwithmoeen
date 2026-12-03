-- T-71 (follow-up to T-70, BR-132): a database check on day_plans.drive_hours, the same as the one on the stop
-- hours: from 0 to 16, in half hours. Every drive hours value is 0 until the office types one, and the office
-- screen has accepted only half hours since T-70, so no stored row can break it. It stops with an error, and
-- changes nothing, if a row does break it. Running it again changes nothing.
-- npm run db:push gives the same check, with the same name, from lib/db/schema.ts.
SET client_min_messages TO warning;
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'day_plans_drive_hours_check' AND conrelid = 'day_plans'::regclass) THEN
    ALTER TABLE day_plans
      ADD CONSTRAINT day_plans_drive_hours_check CHECK (drive_hours >= 0 AND drive_hours <= 16 AND (drive_hours * 2) = round(drive_hours * 2));
  END IF;
END $$;

COMMIT;
