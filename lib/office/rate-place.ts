import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelRates, jeepLines, vehicleRates } from "@/lib/db/schema";

// T-72 (BR-90): a rate place is a place named on a hotel rate, a vehicle rate, or a jeep line. This is the same
// lock as the place and start city saves in lib/office/rates.ts, so a jeep line or an air fare saved at the same
// moment as a place rename runs one after the other. It lives here, and not in rates.ts, because rates.ts
// imports the modules that use it.
export const RATE_NAMES_LOCK = 4801;
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function lockRatePlaces(tx: Transaction) {
  await tx.execute(sql`select pg_advisory_xact_lock(${RATE_NAMES_LOCK})`);
}

// The rate place with that name, matched without regard to case, spelled as the rate rows spell it. Undefined when
// no rate row names it, so a typing slip cannot start a new place.
export async function findRatePlace(tx: Transaction, text: string) {
  const wanted = text.trim().replace(/\s+/g, " ").toLowerCase();
  if (!wanted) return undefined;
  const [hotels, vehicles, jeeps] = await Promise.all([
    tx.selectDistinct({ place: hotelRates.place }).from(hotelRates),
    tx.selectDistinct({ place: vehicleRates.place }).from(vehicleRates),
    tx.selectDistinct({ place: jeepLines.place }).from(jeepLines),
  ]);
  return [...hotels, ...vehicles, ...jeeps].map((row) => row.place).find((place) => place.trim().replace(/\s+/g, " ").toLowerCase() === wanted);
}
