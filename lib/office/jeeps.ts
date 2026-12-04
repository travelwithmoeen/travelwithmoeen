import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { jeepLines } from "@/lib/db/schema";
import { can, isOwner } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session";
import { forbidden, type ActionResult } from "@/lib/http/result";
import { recordActivity } from "@/lib/office/activity";
import { findRatePlace, lockRatePlaces } from "@/lib/office/rate-place";
import { readRecordId } from "@/lib/office/record-id";
import { readAmount, readCount } from "@/lib/rates";

// T-72 (BR-136, BR-138): add and delete a jeep line. The Owner and the Manager add one, through the rates
// permission. Only the Owner deletes one, because deleting a price row is the Owner's alone (BR-03, BR-125). Every
// live jeep line for a quote's place and mode is added to that quote, as today, so buildQuote needs no change.
// Each save writes one activity row.
export const JEEP_LABEL_MAX = 80;
export const JEEP_PEOPLE_MAX = 20;
const MODES = ["road", "air", "both"] as const;

const MODE_TEXT = { road: "by road", air: "by air", both: "by road or air" } as const;

export async function addJeepLineAs(actor: SessionUser, formData: FormData): Promise<ActionResult> {
  if (!can(actor, "rates.edit")) return forbidden("You cannot change a price.");
  const mode = String(formData.get("mode") ?? "").trim();
  if (!(MODES as readonly string[]).includes(mode)) return { ok: false, error: "Choose Road, Air, or Both." };
  const label = String(formData.get("label") ?? "").trim().replace(/\s+/g, " ");
  if (!label) return { ok: false, error: "Enter the jeep line's label." };
  if (label.length > JEEP_LABEL_MAX) return { ok: false, error: `Enter a label of ${JEEP_LABEL_MAX} characters or less.` };
  const people = readCount(String(formData.get("people") ?? ""), "the people for each jeep", JEEP_PEOPLE_MAX);
  if (!people.ok) return people;
  if (people.count < 1) return { ok: false, error: "Enter at least 1 person for each jeep." };
  const amount = readAmount(String(formData.get("amount") ?? ""));
  if (!amount.ok) return amount;
  const live = ["on", "true", "1"].includes(String(formData.get("live") ?? ""));
  return db.transaction(async (tx): Promise<ActionResult> => {
    await lockRatePlaces(tx);
    const place = await findRatePlace(tx, String(formData.get("place") ?? ""));
    if (!place) return { ok: false, error: "Choose a place that has rates. Add a new place on the Hotels tab first." };
    const same = await tx
      .select({ label: jeepLines.label })
      .from(jeepLines)
      .where(and(eq(jeepLines.place, place), eq(jeepLines.mode, mode)));
    if (same.some((row) => row.label.trim().toLowerCase() === label.toLowerCase())) {
      return { ok: false, error: `${place} already has a jeep line named ${label} for that mode. Change it in the table.` };
    }
    const [row] = await tx.insert(jeepLines).values({ place, mode, label, people: people.count, amount: amount.amount, live }).returning({ id: jeepLines.id });
    if (!row) return { ok: false, error: "The jeep line could not be added." };
    await recordActivity(tx, actor, { kind: "jeep_line", recordId: row.id, text: `Added jeep line ${label}, ${place}, ${MODE_TEXT[mode as (typeof MODES)[number]]}` });
    return { ok: true, message: `Jeep line added: ${label}, ${place}.` };
  });
}

export async function deleteJeepLineAs(actor: SessionUser, formData: FormData): Promise<ActionResult> {
  if (!isOwner(actor)) return forbidden("Only the Owner can delete a price row.");
  const id = readRecordId(formData.get("id"));
  if (id === null) return { ok: false, error: "That jeep line was not found." };
  return db.transaction(async (tx): Promise<ActionResult> => {
    await lockRatePlaces(tx);
    const [row] = await tx.delete(jeepLines).where(eq(jeepLines.id, id)).returning({ label: jeepLines.label, place: jeepLines.place });
    if (!row) return { ok: false, error: "That jeep line was not found." };
    await recordActivity(tx, actor, { kind: "jeep_line", recordId: id, text: `Deleted jeep line ${row.label}, ${row.place}` });
    return { ok: true, message: `Jeep line deleted: ${row.label}, ${row.place}.` };
  });
}
