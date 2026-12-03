import { MAX_COUNT, readHotelChoice, readMarginPercent, type DayEdit, type MarginPercent, type NightEdit, type QuoteInput } from "@/lib/quote";
import { readAmount, readCount, readHotelOnlyDays, readNightEdit } from "@/lib/rates";
import { readTravelDate } from "@/lib/seasons";

// T-77: the choices of a quote request, read from a JSON body into a QuoteInput. POST /api/quote and the guest
// save, POST /api/quote/save, both read their body here, so a guest's save has the same checks as a guest's price
// (BR-145). Who may send a margin, a night or day edit, lunch, tickets off, or a vehicle count is the access:
// a guest has none of them.
export type QuoteAccess = { signedIn: boolean; rateEditor: boolean };
export type ReadQuoteRequest = { ok: true; input: QuoteInput } | { ok: false; error: string };

function text(body: Record<string, unknown>, key: string) {
  const value = body[key];
  return value === undefined || value === null ? "" : String(value);
}

export function readQuoteRequest(body: Record<string, unknown>, access: QuoteAccess): ReadQuoteRequest {
  const { signedIn, rateEditor } = access;
  // T-37h (BR-31, BR-50): the hotel choice, With hotel when it is left out. Hotel only sends its nights,
  // and its days are the nights plus one.
  const choice = readHotelChoice(text(body, "hotelChoice"));
  if (!choice.ok) return choice;
  const hotelChoice = choice.choice;
  const days = hotelChoice === "only" ? readHotelOnlyDays(text(body, "nights")) : readCount(text(body, "days"), "the days", 60);
  if (!days.ok) return days;
  const adults = readCount(text(body, "adults"), "the adults", 60);
  if (!adults.ok) return adults;
  const children = readCount(text(body, "children") || "0", "the children", 60);
  if (!children.ok) return children;
  const lapInfants = readCount(text(body, "lapInfants") || "0", "the lap infants", 60);
  if (!lapInfants.ok) return lapInfants;
  const seatInfants = readCount(text(body, "seatInfants") || "0", "the infants with a seat", 60);
  if (!seatInfants.ok) return seatInfants;
  // T-73 (BR-140): an optional travel date, YYYY-MM-DD. A date that does not exist, one more than 3 years
  // after today, and a guest date before today in Pakistan time are refused. The office may use a past date.
  const travelDate = readTravelDate(text(body, "travelDate"), signedIn ? "office" : "guest");
  if (!travelDate.ok) return travelDate;
  // An Owner or Manager may price one quote at another margin. A guest quote uses the margin of the season
  // of its travel date, T-73, or else the saved one.
  let margin: MarginPercent | undefined;
  const marginText = text(body, "seasonPercent").trim();
  if (rateEditor && marginText) {
    const read = readMarginPercent(marginText);
    if (!read.ok) return read;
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
    if (!vehicles.ok) return vehicles;
    input.vehicleCount = vehicles.count;
  }
  const share = text(body, "share");
  if (share === "twin" || share === "triple") input.share = share;
  if (input.vehicle.trim().toLowerCase() === "other") {
    const rent = readAmount(text(body, "otherRent"));
    if (!rent.ok) return rent;
    const fuel = readAmount(text(body, "otherFuel"));
    if (!fuel.ok) return fuel;
    const toll = readAmount(text(body, "otherToll"));
    if (!toll.ok) return toll;
    const seats = readCount(text(body, "otherSeats"), "the seats", 60);
    if (!seats.ok) return seats;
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
      if (!read.ok) return read;
      nightEdits.push(read.edit);
    }
    input.nightEdits = nightEdits;
  }
  if (rateEditor && Array.isArray(body.dayEdits)) {
    const dayEdits: DayEdit[] = [];
    for (const edit of body.dayEdits) {
      const row = edit as { day?: unknown; cleared?: unknown; jeep?: unknown; vehicle?: unknown; rent?: unknown; fuel?: unknown };
      const day = readCount(String(row.day ?? ""), "the day", 60);
      if (!day.ok) return day;
      if (row.cleared === true) {
        dayEdits.push({ day: day.count, cleared: true });
        continue;
      }
      if (row.jeep === true) {
        const rent = readAmount(String(row.rent ?? ""));
        if (!rent.ok) return rent;
        const fuel = readAmount(String(row.fuel ?? ""));
        if (!fuel.ok) return fuel;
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
      if (!amount.ok) return amount;
      paidExtras.push({ name: String(row.name ?? ""), amount: amount.amount });
    }
    input.paidExtras = paidExtras;
  }
  return { ok: true, input };
}
