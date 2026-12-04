import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { placeAirFares } from "@/lib/db/schema";
import { can } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session";
import { forbidden, type ActionResult } from "@/lib/http/result";
import { recordActivity } from "@/lib/office/activity";
import { findRatePlace, lockRatePlaces } from "@/lib/office/rate-place";
import { readAmount } from "@/lib/rates";

// T-72 (BR-137, BR-138): the Air fares tab. A rate place can have its own adult air fare from Islamabad. A quote to
// that place uses it in place of the Islamabad ticket, and a place with none uses the Islamabad ticket. Owner and
// Manager only, which is the rates permission. Clearing a fare is an edit, open to the same roles. Each save writes
// one activity row.
//
// Set a place's fare, or clear it. Blank clears: the row is deleted. The place must be a rate place (BR-90),
// matched without regard to case, and it is stored as the rate rows spell it. The fare is a whole number of rupees
// within BR-70.
export async function saveAirFareAs(actor: SessionUser, formData: FormData): Promise<ActionResult> {
  if (!can(actor, "rates.edit")) return forbidden("You cannot change an air fare.");
  const raw = String(formData.get("fare") ?? "").trim();
  const clearing = raw === "";
  const fare = clearing ? null : readAmount(raw);
  if (fare && !fare.ok) return fare;
  return db.transaction(async (tx): Promise<ActionResult> => {
    await lockRatePlaces(tx);
    const place = await findRatePlace(tx, String(formData.get("place") ?? ""));
    if (!place) return { ok: false, error: "That place was not found. Choose a place that has rates." };
    const [existing] = await tx.select({ fare: placeAirFares.fare }).from(placeAirFares).where(eq(placeAirFares.place, place)).limit(1);
    if (!fare) {
      if (!existing) return { ok: true, message: "That place already uses the Islamabad ticket." };
      await tx.delete(placeAirFares).where(eq(placeAirFares.place, place));
      await recordActivity(tx, actor, { kind: "air_fare", recordId: place, text: `Cleared the air fare of ${place}, it uses the Islamabad ticket` });
      return { ok: true, message: "Air fare cleared. The Islamabad ticket applies." };
    }
    await tx
      .insert(placeAirFares)
      .values({ place, fare: fare.amount })
      .onConflictDoUpdate({ target: placeAirFares.place, set: { fare: fare.amount } });
    await recordActivity(tx, actor, { kind: "air_fare", recordId: place, text: `${existing ? "Saved" : "Set"} the air fare of ${place}, ${fare.amount}` });
    return { ok: true, message: "Air fare saved." };
  });
}
