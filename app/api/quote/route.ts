import { getQuoteAccess } from "@/lib/auth/quote-access";
import { buildQuote, HOTEL_CHOICES, MAX_COUNT, readHotelChoice, readMarginPercent, type DayEdit, type HotelChoice, type MarginPercent, type NightEdit, type QuoteInput } from "@/lib/quote";
import { readTravelDate } from "@/lib/seasons";
import { entryTicketsForQuote } from "@/lib/entry-tickets";
import { loadCatalog, readAmount, readCount, readHotelOnlyDays, readNightEdit } from "@/lib/rates";

function text(body: Record<string, unknown>, key: string) {
  const value = body[key];
  return value === undefined || value === null ? "" : String(value);
}

export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "The quote could not be read." }, { status: 400 });
  }
  const { signedIn, rateEditor } = await getQuoteAccess();
  // T-37h (BR-31, BR-50): the hotel choice, With hotel when it is left out. Hotel only sends its nights,
  // and its days are the nights plus one.
  const choice = readHotelChoice(text(body, "hotelChoice"));
  if (!choice.ok) return Response.json(choice, { status: 400 });
  const hotelChoice = choice.choice;
  const days = hotelChoice === "only" ? readHotelOnlyDays(text(body, "nights")) : readCount(text(body, "days"), "the days", 60);
  if (!days.ok) return Response.json(days, { status: 400 });
  const adults = readCount(text(body, "adults"), "the adults", 60);
  if (!adults.ok) return Response.json(adults, { status: 400 });
  const children = readCount(text(body, "children") || "0", "the children", 60);
  if (!children.ok) return Response.json(children, { status: 400 });
  const lapInfants = readCount(text(body, "lapInfants") || "0", "the lap infants", 60);
  if (!lapInfants.ok) return Response.json(lapInfants, { status: 400 });
  const seatInfants = readCount(text(body, "seatInfants") || "0", "the infants with a seat", 60);
  if (!seatInfants.ok) return Response.json(seatInfants, { status: 400 });
  // T-73 (BR-140): an optional travel date, YYYY-MM-DD. A date that does not exist, one more than 3 years
  // after today, and a guest date before today in Pakistan time are refused. The office may use a past date.
  const travelDate = readTravelDate(text(body, "travelDate"), signedIn ? "office" : "guest");
  if (!travelDate.ok) return Response.json(travelDate, { status: 400 });
  // An Owner or Manager may price one quote at another margin. A guest quote uses the margin of the season
  // of its travel date, T-73, or else the saved one.
  let margin: MarginPercent | undefined;
  const marginText = text(body, "seasonPercent").trim();
  if (rateEditor && marginText) {
    const read = readMarginPercent(marginText);
    if (!read.ok) return Response.json(read, { status: 400 });
    margin = read.percent;
  }
  const input: QuoteInput = {
    hotelChoice,
    place: text(body, "place"),
    startCity: text(body, "startCity"),
    mode: text(body, "mode") === "air" ? "air" : "road",
    days: days.count,
    adults: adults.count,
    children: children.count,
    lapInfants: lapInfants.count,
    seatInfants: seatInfants.count,
    grade: text(body, "grade"),
    vehicle: text(body, "vehicle"),
    roomCount: text(body, "roomCount") ? Number(text(body, "roomCount")) : undefined,
    guide: body.guide === true,
    meals: body.meals === true,
    // Lunch is an office choice (BR-88). A guest who sends it gets the quote without it.
    lunch: rateEditor && body.lunch === true,
    // BR-89: only the office can leave the air tickets out. A guest quote always has them.
    tickets: rateEditor ? body.tickets !== false : true,
    seasonPercent: margin,
    ...(travelDate.date ? { travelDate: travelDate.date } : {}),
    otherNote: text(body, "otherNote"),
  };
  // BR-92: only an Owner or a Manager can type a vehicle count. A guest gets the automatic count.
  const vehicleCountText = text(body, "vehicleCount").trim();
  if (rateEditor && vehicleCountText) {
    const vehicles = readCount(vehicleCountText, "the vehicles", MAX_COUNT);
    if (!vehicles.ok) return Response.json(vehicles, { status: 400 });
    input.vehicleCount = vehicles.count;
  }
  const share = text(body, "share");
  if (share === "twin" || share === "triple") input.share = share;
  if (input.vehicle.trim().toLowerCase() === "other") {
    const rent = readAmount(text(body, "otherRent"));
    if (!rent.ok) return Response.json(rent, { status: 400 });
    const fuel = readAmount(text(body, "otherFuel"));
    if (!fuel.ok) return Response.json(fuel, { status: 400 });
    const toll = readAmount(text(body, "otherToll"));
    if (!toll.ok) return Response.json(toll, { status: 400 });
    const seats = readCount(text(body, "otherSeats"), "the seats", 60);
    if (!seats.ok) return Response.json(seats, { status: 400 });
    input.otherRent = rent.amount;
    input.otherFuel = fuel.amount;
    input.otherToll = toll.amount;
    input.otherSeats = seats.count;
  }
  if (rateEditor && Array.isArray(body.nightEdits)) {
    const nightEdits: NightEdit[] = [];
    for (const edit of body.nightEdits) {
      const row = edit as { night?: unknown; rate?: unknown; grade?: unknown; hotelName?: unknown };
      const read = readNightEdit(String(row.night ?? ""), String(row.grade ?? ""), String(row.rate ?? ""), String(row.hotelName ?? ""), nightEdits);
      if (!read.ok) return Response.json(read, { status: 400 });
      nightEdits.push(read.edit);
    }
    input.nightEdits = nightEdits;
  }
  if (rateEditor && Array.isArray(body.dayEdits)) {
    const dayEdits: DayEdit[] = [];
    for (const edit of body.dayEdits) {
      const row = edit as { day?: unknown; cleared?: unknown; jeep?: unknown; vehicle?: unknown; rent?: unknown; fuel?: unknown };
      const day = readCount(String(row.day ?? ""), "the day", 60);
      if (!day.ok) return Response.json(day, { status: 400 });
      if (row.cleared === true) {
        dayEdits.push({ day: day.count, cleared: true });
        continue;
      }
      if (row.jeep === true) {
        const rent = readAmount(String(row.rent ?? ""));
        if (!rent.ok) return Response.json(rent, { status: 400 });
        const fuel = readAmount(String(row.fuel ?? ""));
        if (!fuel.ok) return Response.json(fuel, { status: 400 });
        dayEdits.push({ day: day.count, jeep: true, rent: rent.amount, fuel: fuel.amount });
        continue;
      }
      const vehicle = String(row.vehicle ?? "").trim();
      if (vehicle) dayEdits.push({ day: day.count, vehicle });
    }
    input.dayEdits = dayEdits;
  }
  if (rateEditor && Array.isArray(body.paidExtras)) {
    const paidExtras: { name: string; amount: number }[] = [];
    for (const extra of body.paidExtras) {
      const row = extra as { name?: unknown; amount?: unknown };
      const amount = readAmount(String(row.amount ?? ""));
      if (!amount.ok) return Response.json(amount, { status: 400 });
      paidExtras.push({ name: String(row.name ?? ""), amount: amount.amount });
    }
    input.paidExtras = paidExtras;
  }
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

