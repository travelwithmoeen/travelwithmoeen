import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { dayPlans } from "@/lib/db/schema";
import { dayPlanRowsFor } from "@/lib/office/day-plans";
import { storedOptions } from "@/lib/office/package-options";
import { entryTicketsOf, packageDays } from "@/lib/package";
import { storedPlace, type QuoteInput } from "@/lib/quote";

// T-76 (BR-143, design section 20): the entry tickets of the stops on the days a quote includes, for a quote
// with no package options ticked. buildQuote does not build days, so the caller passes this list to it. The days
// are the ones packageDays builds for the quote's place, mode, and days, so a trip too short for its way out and
// way back, or a place with no day plans, has none, and a day cut off the end of a short trip adds none. Options
// are read but none is ticked, so a day an option swaps in is not on a plain quote. Hotel only has no tickets.
export async function entryTicketsForQuote(input: Pick<QuoteInput, "hotelChoice" | "place" | "mode" | "days" | "startCity">) {
  if (input.hotelChoice === "only") return [];
  const place = storedPlace(input.place);
  if (!place) return [];
  const rows = await db.select().from(dayPlans).where(eq(dayPlans.place, place)).orderBy(asc(dayPlans.part), asc(dayPlans.position), asc(dayPlans.id));
  if (rows.length === 0) return [];
  const [plans, options] = await Promise.all([dayPlanRowsFor(db, rows), storedOptions(db)]);
  const built = packageDays({ place, mode: input.mode, days: input.days, startCity: input.startCity }, plans, options, []);
  return built.ok ? entryTicketsOf(built.days) : [];
}
