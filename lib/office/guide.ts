import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { guideRates, hotelRates, jeepLines, vehicleRates } from "@/lib/db/schema";
import { can } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session";
import { forbidden, type ActionResult } from "@/lib/http/result";
import { recordActivity } from "@/lib/office/activity";
import { readAmount } from "@/lib/rates";

// T-75 (BR-142, BR-150): the Guide prices tab. Each rate place can have its own guide price for each day.
// Owner and Manager only, which is the rates permission. Each save writes one activity row.
// The same lock as the place rename in lib/office/rates.ts (RATE_NAMES_LOCK in lib/office/fuel.ts), so a
// guide save and a rename run one after the other.
const RATE_NAMES_LOCK = 4801;

// Set a place's guide price, or clear it. Blank clears: the row is deleted and the place uses the guide per day
// in the pricing rules (BR-87). The place must be a rate place (BR-90), matched without regard to case, and
// it is stored as the rate rows spell it. The amount is a whole number of rupees within BR-70.
export async function saveGuideRateAs(actor: SessionUser, formData: FormData): Promise<ActionResult> {
  if (!can(actor, "rates.edit")) return forbidden("You cannot change a guide price.");
  const place = String(formData.get("place") ?? "").trim().replace(/\s+/g, " ");
  if (!place) return { ok: false, error: "That place was not found. Choose a place that has rates." };
  const raw = String(formData.get("perDay") ?? "").trim();
  const clearing = raw === "";
  const amount = clearing ? null : readAmount(raw);
  if (amount && !amount.ok) return amount;
  return db.transaction(async (tx): Promise<ActionResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(${RATE_NAMES_LOCK})`);
    const [hotels, vehicles, jeeps] = await Promise.all([
      tx.selectDistinct({ place: hotelRates.place }).from(hotelRates),
      tx.selectDistinct({ place: vehicleRates.place }).from(vehicleRates),
      tx.selectDistinct({ place: jeepLines.place }).from(jeepLines),
    ]);
    const known = [...hotels, ...vehicles, ...jeeps].map((row) => row.place).find((row) => row.toLowerCase() === place.toLowerCase());
    if (!known) return { ok: false, error: "That place was not found. Choose a place that has rates." };
    const [existing] = await tx.select({ perDay: guideRates.perDay }).from(guideRates).where(eq(guideRates.place, known)).limit(1);
    if (!amount) {
      if (!existing) return { ok: true, message: "That place already uses the pricing rule." };
      await tx.delete(guideRates).where(eq(guideRates.place, known));
      await recordActivity(tx, actor, { kind: "guide_rate", recordId: known, text: `Cleared the guide price of ${known}, it uses the pricing rule` });
      return { ok: true, message: "Guide price cleared. The pricing rule applies." };
    }
    await tx
      .insert(guideRates)
      .values({ place: known, perDay: amount.amount })
      .onConflictDoUpdate({ target: guideRates.place, set: { perDay: amount.amount } });
    await recordActivity(tx, actor, { kind: "guide_rate", recordId: known, text: `${existing ? "Saved" : "Set"} the guide price of ${known}, ${amount.amount} a day` });
    return { ok: true, message: "Guide price saved." };
  });
}
