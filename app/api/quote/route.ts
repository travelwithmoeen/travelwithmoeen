import { getQuoteAccess } from "@/lib/auth/quote-access";
import { buildQuote, HOTEL_CHOICES, type HotelChoice } from "@/lib/quote";
import { readQuoteRequest } from "@/lib/quote-request";
import { entryTicketsForQuote } from "@/lib/entry-tickets";
import { loadCatalog } from "@/lib/rates";

export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "The quote could not be read." }, { status: 400 });
  }
  const access = await getQuoteAccess();
  const { signedIn } = access;
  const read = readQuoteRequest(body, access);
  if (!read.ok) return Response.json(read, { status: 400 });
  const input = read.input;
  const hotelChoice = input.hotelChoice ?? "with";
  const catalog = await loadCatalog();
  // T-76 (BR-143): the entry tickets of the stops on the trip's days, for a guest and for staff alike.
  input.entryTickets = await entryTicketsForQuote(input);
  const quote = buildQuote(input, catalog);
  if (!quote.ok) return Response.json(quote, { status: 400 });
  if (!signedIn) {
    // BR-50: a guest gets one total for the choice they made, with no lines and no profit.
    return Response.json({ ok: true, total: quote.total, hotelName: quote.hotelName, vehicleCount: quote.vehicleCount });
  }
  // BR-50: staff also see one total for each choice, from the same quote. A choice that cannot be
  // priced has its reason instead.
  const totals = {} as Record<HotelChoice, { total: number } | { error: string }>;
  for (const each of HOTEL_CHOICES) {
    const priced = each === hotelChoice ? quote : buildQuote({ ...input, hotelChoice: each }, catalog);
    totals[each] = priced.ok ? { total: priced.total } : { error: priced.error };
  }
  return Response.json({ ...quote, totals });
}

