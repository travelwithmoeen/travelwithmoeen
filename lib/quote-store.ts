import { db } from "@/lib/db";
import { quoteDays, quoteExtras, quoteNights, quotes } from "@/lib/db/schema";
import { vehicleKey, type QuoteInput, type QuoteSuccess } from "@/lib/quote";
import { insertWithCode } from "@/lib/quote-code";

// T-77 (BR-144, BR-145): the one place a priced quote is written to the database. saveQuoteAs, the office save, and
// saveGuestQuote, the guest save, both call it, so an office quote and a guest quote have the same columns, the same
// nights, days, and paid extras, and the same code. The caller runs it inside its own transaction.
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function storeQuote(
  tx: Transaction,
  { input, quote, source }: { input: QuoteInput; quote: QuoteSuccess; source: "office" | "guest" },
): Promise<{ id: number; code: string } | null> {
  // T-37h: Hotel only has no trip, so it keeps no start city, travel mode, vehicle, or services of a trip. Its
  // days are the nights plus one.
  const only = quote.hotelChoice === "only";
  // T-73 (BR-144): the code is drawn again when the unique index refuses it. Each try runs in its own savepoint,
  // so a refused code does not end the save.
  const saved = await insertWithCode(async (code) => {
    const [row] = await tx.transaction((attempt) =>
      attempt
        .insert(quotes)
        .values({
          code,
          source,
          travelDate: input.travelDate ?? null,
          seasonName: quote.seasonName,
          hotelChoice: quote.hotelChoice,
          place: input.place,
          startCity: only ? "" : input.startCity,
          mode: only ? "road" : input.mode,
          days: input.days,
          adults: input.adults,
          children: input.children,
          lapInfants: input.lapInfants,
          seatInfants: input.seatInfants,
          grade: input.grade,
          vehicle: only ? "" : input.vehicle,
          otherNote: only ? "" : (input.otherNote ?? ""),
          otherSeats: !only && vehicleKey(input.vehicle) === "other" ? (input.otherSeats ?? null) : null,
          guide: !only && input.guide,
          // No hotel has no meals.
          meals: quote.hotelChoice !== "none" && input.meals,
          lunch: quote.hotelChoice !== "none" && Boolean(input.lunch),
          roomCount: quote.hotelChoice === "none" ? null : (input.roomCount ?? null),
          vehicleCount: only ? null : (input.vehicleCount ?? null),
          tickets: !only && input.tickets !== false,
          seasonPercent: quote.seasonPercent,
          subtotal: quote.subtotal,
          profit: quote.profit,
          total: quote.total,
        })
        .returning({ id: quotes.id, code: quotes.code }),
    );
    return row;
  });
  if (!saved) return null;
  if (quote.nights.length > 0) {
    // T-61 (BR-112), T-37h: a night whose grade staff picked or whose rate they typed is marked, so the package
    // keeps it for this grade. Change per night is With hotel only.
    const typedNights = new Set(quote.hotelChoice === "with" ? (input.nightEdits ?? []).map((edit) => edit.night) : []);
    await tx.insert(quoteNights).values(quote.nights.map((night) => ({ quoteId: saved.id, ...night, typed: typedNights.has(night.night) })));
  }
  if (quote.days.length > 0) {
    await tx.insert(quoteDays).values(
      quote.days.map((day) => ({
        quoteId: saved.id,
        day: day.day,
        vehicle: day.vehicle,
        rent: day.rent,
        fuel: day.fuel,
        toll: day.toll,
        cleared: day.cleared,
      })),
    );
  }
  const extras = only ? [] : (input.paidExtras ?? []);
  if (extras.length > 0) {
    await tx.insert(quoteExtras).values(extras.map((extra) => ({ quoteId: saved.id, name: extra.name, amount: extra.amount })));
  }
  return { id: saved.id, code: saved.code };
}
