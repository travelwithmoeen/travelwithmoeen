import { seasonFor, type SeasonPlan } from "@/lib/seasons";

export const GUEST_GRADES = ["Deluxe", "Executive", "Luxury", "Ultra Luxury"] as const;
export type GuestGrade = (typeof GUEST_GRADES)[number];
export type HotelGrade = GuestGrade | "Premier";
export type TripMode = "road" | "air";
// The profit margin: any whole percent from 0 to 100 (BR-22, BR-43). The database column and the
// request field keep the older name season_percent / seasonPercent, so old quotes still read.
export type MarginPercent = number;
export const MARGIN_MAX = 100;
// The starting value until Moeen answers S-2.
export const DEFAULT_MARGIN = 20;

export function isMarginPercent(value: unknown): value is MarginPercent {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MARGIN_MAX;
}

// Reads a margin typed in a form or sent in a request. Blank, negative, decimal, and non-numeric
// values are refused, as is anything over 100.
export function readMarginPercent(raw: string): { ok: true; percent: MarginPercent } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text) return { ok: false, error: "Enter a profit margin from 0 to 100." };
  if (!/^\d+$/.test(text)) return { ok: false, error: "Enter the profit margin as a whole number from 0 to 100." };
  const percent = Number(text);
  if (percent > MARGIN_MAX) return { ok: false, error: "Enter a profit margin of 100 or less." };
  return { ok: true, percent };
}

// Every grade a hotel rate row can have. Premier is stored but not offered to guests.
export const HOTEL_GRADES: readonly HotelGrade[] = ["Deluxe", "Premier", "Executive", "Luxury", "Ultra Luxury"];
const MAX_DAYS = 60;
// The most rooms or vehicles one quote can have.
export const MAX_COUNT = 60;
// A twin room holds two. The automatic room count for more than two uses the people-per-room rule.
const TWIN_ROOM_PEOPLE = 2;
const TAOBAT_SHEET_PLACE = "Neelum Taobat Arang Kel";
const TAOBAT_PLACE = "Taobat";
// Air rate rows are stored with this start city, whichever city the flight leaves from.
export const AIR_RATE_CITY = "Air";
// T-37h (design section 5): Hotel only uses the place's Islamabad road rate row for the grade, or its
// Air row when it has no Islamabad road row.
const HOTEL_ONLY_CITY = "Islamabad";

// T-37h (BR-31, BR-50, sign-off rows S-3 to S-8): the three hotel choices. With hotel has a hotel and
// the other services. No hotel keeps the other services and drops the hotel. Hotel only is the hotel
// nights alone. The default is one constant, so a change from Moeen is one line plus its check.
export const HOTEL_CHOICES = ["with", "none", "only"] as const;
export type HotelChoice = (typeof HOTEL_CHOICES)[number];
export const DEFAULT_HOTEL_CHOICE: HotelChoice = "with";
export const HOTEL_CHOICE_LABELS: Record<HotelChoice, string> = { with: "With hotel", none: "No hotel", only: "Hotel only" };

export function isHotelChoice(value: unknown): value is HotelChoice {
  return HOTEL_CHOICES.includes(value as HotelChoice);
}

// Reads a hotel choice sent in a form or a request. Blank is the default. Anything else is refused.
export function readHotelChoice(raw: string): { ok: true; choice: HotelChoice } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text) return { ok: true, choice: DEFAULT_HOTEL_CHOICE };
  return isHotelChoice(text) ? { ok: true, choice: text } : { ok: false, error: "Choose With hotel, No hotel, or Hotel only." };
}

export type HotelRateRow = {
  place: string;
  startCity: string;
  grade: string;
  twin: number;
  triple: number;
  hotelName: string;
  offered: boolean;
};

export type VehicleRateRow = {
  place: string;
  startCity: string;
  mode: TripMode;
  vehicle: string;
  rent: number;
  fuel: number;
  toll: number;
  seats: number;
  live: boolean;
};

// From T-48 the Lahore and Karachi adds are read from the start city (BR-91), not from here.
export type AirExtraRow = {
  islamabadTicket: number;
  welcomePack: number;
  entry: number;
  infantExtra: number;
  sticker: number;
};

// BR-91: where a trip starts. airExtra is added to the Islamabad ticket on an air trip. On a road
// trip longer than longRouteAfterDays, longRoutePerVehicleDay is added for each later day and vehicle.
export type StartCityRow = {
  name: string;
  road: boolean;
  air: boolean;
  airExtra: number;
  longRouteAfterDays: number | null;
  longRoutePerVehicleDay: number;
};

// BR-87: the rules the office changes on the Pricing rules tab, read from the database.
export type PricingRules = {
  guidePerDay: number;
  breakfastPerPerson: number;
  childFarePercent: number;
  lapInfantFare: number;
  seatInfantFare: number;
  peoplePerRoom: number;
};

// T-74 (BR-141): the fuel of a vehicle, matched with vehicleKey, and the kilometers of a route. An air
// route's startCity is Air.
export type VehicleFuelRow = { vehicle: string; fuel: "petrol" | "diesel"; kmPerLiter: number };
// T-75 (BR-142): a place's own guide price for each day.
export type GuideRateRow = { place: string; perDay: number };
// T-72 (BR-137): a rate place's own adult air fare from Islamabad.
export type AirFareRow = { place: string; fare: number };
export type RouteKmRow = { place: string; startCity: string; mode: TripMode; outAndBack: number; perMiddleDay: number };

// BR-87 and BR-88: per person, dinner for each night and lunch for each day.
export type MealRateRow = { grade: string; dinner: number; lunch: number };

export type JeepLineRow = {
  place: string;
  mode: TripMode | "both";
  label: string;
  people: number;
  amount: number;
  live: boolean;
};

export type RateCatalog = {
  hotels: HotelRateRow[];
  vehicles: VehicleRateRow[];
  air: AirExtraRow;
  startCities: StartCityRow[];
  jeeps: JeepLineRow[];
  seasonPercent: MarginPercent;
  // T-73 (BR-139): the season plans, read for the travel date. Left out, or empty, no date has a season.
  seasonPlans?: SeasonPlan[];
  // Null until the pricing rules are stored (drizzle/0004_pricing_rules.sql).
  rules: PricingRules | null;
  meals: MealRateRow[];
  // T-74 (BR-141): fuel by kilometers. Left out, empty, or with no price, every day keeps its daily fuel.
  vehicleFuel?: VehicleFuelRow[];
  routeKm?: RouteKmRow[];
  // T-75 (BR-142): the places' own guide prices. Left out, or with no row for the place, the guide per day in the pricing rules.
  guideRates?: GuideRateRow[];
  // T-72 (BR-137): the places' own adult air fares. Left out, or with no row for the place, the Islamabad ticket.
  airFares?: AirFareRow[];
  petrolPerLiter?: number | null;
  dieselPerLiter?: number | null;
};

// BR-46 and BR-84: a night changed on the office Quote screen. It has a typed rate for every room that
// night, or a grade, which uses that grade's rate row for the night's priced-as place.
export type NightEdit = { night: number; rate?: number; grade?: string; hotelName?: string };
export type DayEdit = {
  day: number;
  cleared?: boolean;
  jeep?: boolean;
  vehicle?: string;
  rent?: number;
  fuel?: number;
};

export type QuoteInput = {
  // T-37h: With hotel when it is left out. Hotel only has days of the nights plus one.
  hotelChoice?: HotelChoice;
  place: string;
  startCity: string;
  mode: TripMode;
  days: number;
  adults: number;
  children: number;
  lapInfants: number;
  seatInfants: number;
  grade: string;
  vehicle: string;
  vehicleCount?: number;
  roomCount?: number;
  share?: "twin" | "triple";
  guide: boolean;
  // Dinner each night (BR-37). The field keeps the name meals, as on a saved quote.
  meals: boolean;
  // Lunch each day, for an office quote only (BR-88).
  lunch?: boolean;
  // BR-89: the air tickets, on unless the office turns them off. A guest quote always has them.
  tickets?: boolean;
  // BR-140, BR-22: the margin an Owner or a Manager sent. Without it, the margin of the season of the travel
  // date, T-73, and without that, the saved margin in BR-22.
  seasonPercent?: MarginPercent;
  // T-73 (BR-140): the travel date, YYYY-MM-DD, already checked by readTravelDate.
  travelDate?: string;
  nightEdits?: NightEdit[];
  // T-61 (BR-112): the priced-as place of each night, night 1 first, from a package's day plans. A
  // blank place, a missing night, or a place with no offered rate row for this trip uses the quote's
  // place. A guest quote never sends it.
  pricePlaces?: string[];
  // T-76 (BR-143): the entry tickets of the stops on the trip's days, built by the caller from the day plans
  // with packageDays, because lib/package.ts calls buildQuote. A ticket is for each adult and child.
  entryTickets?: { name: string; amount: number }[];
  dayEdits?: DayEdit[];
  paidExtras?: { name: string; amount: number }[];
  otherNote?: string;
  otherRent?: number;
  otherFuel?: number;
  otherToll?: number;
  otherSeats?: number;
};

export type NightLine = { night: number; rate: number; hotelName: string };
// T-74 (BR-141): fuelWorking is set on a day whose fuel came from kilometers, such as "650 km × 280 ÷ 14 km per liter".
export type DayLine = { day: number; vehicle: string; rent: number; fuel: number; toll: number; cleared: boolean; fuelWorking?: string };
// working is the sum behind the amount, shown next to it on the office quote (BR-93). It is built here
// from the same numbers as the amount. Read as a sum, with the words and "on night 2" left out, its
// numbers give the amount. A guest response never has lines (BR-50).
export type QuoteLine = { label: string; amount: number; working: string };

export type QuoteSuccess = {
  ok: true;
  hotelChoice: HotelChoice;
  subtotal: number;
  profit: number;
  total: number;
  seasonPercent: MarginPercent;
  // T-73 (BR-140): the season the travel date fell in, or null for no date or no season.
  seasonName: string | null;
  nights: NightLine[];
  days: DayLine[];
  lines: QuoteLine[];
  averageNightly: number;
  averageGrade: string;
  nearestGrade: boolean;
  vehicleCount: number;
  rooms: number;
  // BR-92: the counts the quote works out itself, shown with Auto when staff have not typed one.
  autoVehicleCount: number;
  autoRooms: number;
  vehicleName: string;
  hotelName: string;
};

export type QuoteResult = QuoteSuccess | { ok: false; error: string };

export function storedPlace(place: string) {
  return place.trim() === TAOBAT_SHEET_PLACE ? TAOBAT_PLACE : place.trim();
}

export function vehicleKey(name: string) {
  const key = name.trim().toLowerCase().replace(/\s+/g, " ");
  if (key === "parado" || key === "prado") return "prado";
  return key;
}

function isGrade(value: string): value is HotelGrade {
  return HOTEL_GRADES.includes(value as HotelGrade);
}

function whole(value: number) {
  return Number.isInteger(value) && value >= 0;
}

function rupeeText(value: number) {
  return value.toLocaleString("en-US");
}

function countText(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

// The stored start city with that name, in any case, or undefined.
export function findStartCity(startCities: StartCityRow[], name: string) {
  const key = name.trim().toLowerCase();
  return startCities.find((row) => row.name.trim().toLowerCase() === key);
}

// BR-21 and BR-91: the Islamabad ticket plus the start city's air extra, and the child fare as a
// percent of it. The package's flight ticket note shows the same fares (BR-113). T-72 (BR-137): a place with its
// own air fare uses it in place of the Islamabad ticket, and the start city extra and the child fare still apply on
// top of it. placeFare is that fare, or null for a place with none.
export function airFares(air: AirExtraRow, start: StartCityRow, rules: PricingRules, placeFare: number | null = null) {
  const adultFare = (placeFare ?? air.islamabadTicket) + start.airExtra;
  return { adultFare, childFare: Math.round((adultFare * rules.childFarePercent) / 100) };
}

// T-72 (BR-137): the own air fare of a rate place, or null.
export function placeAirFare(catalog: Pick<RateCatalog, "airFares">, place: string) {
  return catalog.airFares?.find((row) => row.place === place)?.fare ?? null;
}

// T-75 (BR-142): the guide's price for each day. A place with its own price uses it, and every other place uses
// the guide per day in the pricing rules (BR-87). The working says which one priced the line.
function guidePriceFor(catalog: RateCatalog, rules: PricingRules, place: string) {
  const own = catalog.guideRates?.find((row) => row.place === place);
  return own ? { perDay: own.perDay, text: `${rupeeText(own.perDay)} a day (${place} guide price)` } : { perDay: rules.guidePerDay, text: rupeeText(rules.guidePerDay) };
}

// T-74 (BR-141): fuel by kilometers, on the day list buildQuote has made. Day 1 and the last day each have
// half the out and back kilometers (which can end in .5), a one-day trip has all of them, and each other day
// has the middle-day kilometers. A day's fuel is km x price per liter / km per liter, rounded up to the rupee,
// and it replaces the day's daily fuel. A cleared day, a day in the typed set (a jeep day, an Other vehicle),
// and a day whose vehicle has no fuel row or whose fuel has no price keep the fuel they have. All of it is
// whole-number arithmetic in half kilometers and tenths of a liter, so no float error can move a rupee.
function applyFuelByKm(days: DayLine[], typed: Set<number>, totalDays: number, catalog: RateCatalog, route: RouteKmRow | undefined) {
  if (!route) return;
  for (const day of days) {
    if (day.cleared || typed.has(day.day)) continue;
    const fuelRow = catalog.vehicleFuel?.find((row) => vehicleKey(row.vehicle) === vehicleKey(day.vehicle));
    const price = fuelRow ? (fuelRow.fuel === "petrol" ? catalog.petrolPerLiter : catalog.dieselPerLiter) : null;
    if (!fuelRow || !price || price < 1) continue;
    const tenths = Math.round(fuelRow.kmPerLiter * 10);
    if (tenths < 1) continue;
    const edge = day.day === 1 || day.day === totalDays;
    const halfKm = totalDays === 1 ? route.outAndBack * 2 : edge ? route.outAndBack : route.perMiddleDay * 2;
    // km x price / (tenths / 10) = halfKm x price x 5 / tenths
    const top = halfKm * price * 5;
    day.fuel = Math.floor((top + tenths - 1) / tenths);
    const km = halfKm / 2;
    day.fuelWorking = `${km.toLocaleString("en-US", { maximumFractionDigits: 1 })} km × ${rupeeText(price)} ÷ ${fuelRow.kmPerLiter} km per liter`;
  }
}

export function buildQuote(input: QuoteInput, catalog: RateCatalog): QuoteResult {
  // T-37h (BR-31, BR-32): With hotel has a hotel and transport, No hotel has transport only, and Hotel
  // only has the hotel nights only.
  const choice = input.hotelChoice ?? DEFAULT_HOTEL_CHOICE;
  if (!isHotelChoice(choice)) {
    return { ok: false, error: "Choose With hotel, No hotel, or Hotel only." };
  }
  const withHotel = choice !== "none";
  const transport = choice !== "only";
  // BR-19, BR-20, BR-91: a trip starts only from a start city that starts that kind of trip, so a
  // road trip from Karachi is refused while Karachi starts air trips only. Hotel only has no trip.
  const start = transport ? findStartCity(catalog.startCities, input.startCity) : undefined;
  if (transport) {
    if (!start) {
      return { ok: false, error: "Choose a start city." };
    }
    if (input.mode === "road" && !start.road) {
      return { ok: false, error: `A road trip cannot start in ${start.name}.` };
    }
    if (input.mode === "air" && !start.air) {
      return { ok: false, error: `An air trip cannot start in ${start.name}.` };
    }
  }
  // No hotel has no hotel and no meals, so its grade prices nothing.
  if (withHotel) {
    if (!isGrade(input.grade)) {
      return { ok: false, error: "Choose Deluxe, Executive, Luxury, or Ultra Luxury." };
    }
    if (input.grade === "Premier") {
      return { ok: false, error: "Premier is not offered." };
    }
  }
  if (!Number.isInteger(input.days) || input.days < 1 || input.days > MAX_DAYS) {
    return { ok: false, error: choice === "only" ? `Enter 1 to ${MAX_DAYS - 1} nights.` : `Enter a trip of 1 to ${MAX_DAYS} days.` };
  }
  // A package with neither a hotel nor other services is refused. Hotel only with no nights is that
  // package.
  if (choice === "only" && input.days < 2) {
    return { ok: false, error: "Hotel only needs at least one night." };
  }
  if (!whole(input.adults) || !whole(input.children) || !whole(input.lapInfants) || !whole(input.seatInfants)) {
    return { ok: false, error: "Enter a number for each traveler." };
  }
  const seats = input.adults + input.children + input.seatInfants;
  if (seats < 1) {
    return { ok: false, error: "Enter the travelers." };
  }
  const rules = catalog.rules;
  if (!rules) {
    return { ok: false, error: "The pricing rules are not stored yet." };
  }
  // No hotel has no meals (design section 5). Hotel only keeps them.
  const dinner = withHotel && input.meals;
  const lunch = withHotel && Boolean(input.lunch);
  const mealRate = withHotel ? catalog.meals.find((row) => row.grade === input.grade) : undefined;
  if ((dinner || lunch) && !mealRate) {
    return { ok: false, error: "No meal rate is stored for that grade." };
  }

  const place = storedPlace(input.place);
  // The start city or Air the transport rates are stored under.
  const tripCity = start ? (input.mode === "air" ? AIR_RATE_CITY : start.name) : "";
  const offeredRow = (rowPlace: string, rowCity: string, grade: string) =>
    catalog.hotels.find((row) => row.place === rowPlace && row.startCity === rowCity && row.grade === grade && row.offered);
  let hotel: HotelRateRow | undefined;
  if (withHotel) {
    hotel = transport ? offeredRow(place, tripCity, input.grade) : (offeredRow(place, HOTEL_ONLY_CITY, input.grade) ?? offeredRow(place, AIR_RATE_CITY, input.grade));
    if (!hotel) {
      return { ok: false, error: transport ? "No hotel rate is stored for that trip." : `No hotel rate is stored for ${place || "that place"}.` };
    }
  }
  // The start city or Air the hotel rates are stored under.
  const hotelCity = hotel?.startCity ?? tripCity;

  const other = transport && vehicleKey(input.vehicle) === "other";
  let vehicleName = transport ? input.vehicle.trim() : "";
  let rent = 0;
  let fuel = 0;
  let toll = 0;
  let vehicleSeats = 0;
  if (other) {
    if (
      input.otherRent === undefined ||
      input.otherFuel === undefined ||
      input.otherToll === undefined ||
      input.otherSeats === undefined ||
      !whole(input.otherRent) ||
      !whole(input.otherFuel) ||
      !whole(input.otherToll) ||
      !Number.isInteger(input.otherSeats) ||
      input.otherSeats < 1
    ) {
      return { ok: false, error: "Enter the rent, fuel, toll, and seats for Other." };
    }
    rent = input.otherRent;
    fuel = input.otherFuel;
    toll = input.otherToll;
    vehicleSeats = input.otherSeats;
    vehicleName = input.otherNote?.trim() || "Other";
  } else if (transport) {
    const vehicle = catalog.vehicles.find(
      (row) =>
        row.place === place &&
        row.startCity === tripCity &&
        row.mode === input.mode &&
        row.live &&
        vehicleKey(row.vehicle) === vehicleKey(input.vehicle),
    );
    if (!vehicle) {
      return { ok: false, error: "No vehicle rate is stored for that trip." };
    }
    rent = vehicle.rent;
    fuel = vehicle.fuel;
    toll = vehicle.toll;
    vehicleSeats = vehicle.seats;
    vehicleName = vehicle.vehicle;
  }
  if (transport && vehicleSeats < 1) {
    return { ok: false, error: "That vehicle has no seats." };
  }

  // No hotel has no rooms. Hotel only counts its rooms from the party, as With hotel does.
  const autoRooms = !withHotel ? 0 : input.share === "twin" ? Math.ceil(seats / TWIN_ROOM_PEOPLE) : Math.ceil(seats / rules.peoplePerRoom);
  const rooms = withHotel ? (input.roomCount ?? autoRooms) : 0;
  if (withHotel) {
    if (!Number.isInteger(rooms) || rooms < 1) {
      return { ok: false, error: "Enter the rooms." };
    }
    if (rooms > MAX_COUNT) {
      return { ok: false, error: `Enter ${MAX_COUNT} rooms or fewer.` };
    }
  }
  // T-55 (BR-84, sign-off row S-11): only the rooms that hold a third guest use the 3-share rate, and
  // the other rooms use the twin rate. The 3-share rooms are seats minus twice the rooms, from 0 up to
  // the rooms, so 5 seats in 2 rooms is 1 at 3-share and 1 at twin. A typed share prices every room.
  const tripleRooms =
    input.share === "triple" ? rooms : input.share === "twin" ? 0 : Math.min(Math.max(seats - TWIN_ROOM_PEOPLE * rooms, 0), rooms);
  const twinRooms = rooms - tripleRooms;
  // BR-31: nights are the days minus one when the package has a hotel, and none on No hotel.
  const nightsCount = withHotel && input.days > 1 ? input.days - 1 : 0;
  // BR-112: a night's rate row for a grade. The quote's own place unless the night's priced-as place
  // has an offered row for the same start city or Air and grade. Hotel only has no priced-as places,
  // so every night is at its place.
  const gradeRow = (night: number, grade: string) => {
    const own = offeredRow(place, hotelCity, grade);
    const pricePlace = transport ? storedPlace(input.pricePlaces?.[night - 1] ?? "") : "";
    if (!pricePlace || pricePlace === place) return own;
    return offeredRow(pricePlace, hotelCity, grade) ?? own;
  };
  const nightRow = (night: number) => gradeRow(night, input.grade) ?? (hotel as HotelRateRow);
  // T-37h (BR-46, BR-84): Change per night is With hotel only. Each changed night has a typed rate, or
  // a guest grade with a rate row for that night.
  const nightEdits = choice === "with" ? (input.nightEdits ?? []).filter((edit) => edit.night >= 1 && edit.night <= nightsCount) : [];
  const editRows = new Map<number, HotelRateRow>();
  for (const edit of nightEdits) {
    if (edit.rate !== undefined) {
      if (!whole(edit.rate)) return { ok: false, error: `Enter the rate for night ${edit.night}.` };
      continue;
    }
    if (!edit.grade || !GUEST_GRADES.includes(edit.grade as GuestGrade)) {
      return { ok: false, error: `Choose a grade or type a rate for night ${edit.night}.` };
    }
    const row = gradeRow(edit.night, edit.grade);
    if (!row) return { ok: false, error: `No ${edit.grade} hotel rate is stored for night ${edit.night}.` };
    editRows.set(edit.night, row);
  }
  const roomsCost = (row: HotelRateRow) => row.triple * tripleRooms + row.twin * twinRooms;
  // "1 room × 6,000 twin", or both kinds of room in brackets, so a count after them multiplies both.
  const roomsText = (row: HotelRateRow) => {
    const roomParts: string[] = [];
    if (tripleRooms > 0) roomParts.push(`${countText(tripleRooms, "room", "rooms")} × ${rupeeText(row.triple)} 3-share`);
    if (twinRooms > 0) roomParts.push(`${countText(twinRooms, "room", "rooms")} × ${rupeeText(row.twin)} twin`);
    return roomParts.length > 1 ? `(${roomParts.join(" + ")})` : roomParts[0];
  };
  // A night with both kinds of room keeps the average room rate on its line, and the hotel cost uses
  // the exact sum.
  const averageRate = (row: HotelRateRow) => (tripleRooms === 0 ? row.twin : twinRooms === 0 ? row.triple : Math.round(roomsCost(row) / rooms));
  const nights: NightLine[] = [];
  let hotelCost = 0;
  // Plain nights are counted together for each rate row, in the order the trip reaches them.
  const plainGroups: { row: HotelRateRow; count: number }[] = [];
  const editedParts: string[] = [];
  for (let night = 1; night <= nightsCount; night += 1) {
    const edit = nightEdits.find((row) => row.night === night);
    if (edit && edit.rate !== undefined) {
      // A typed night rate is for every room that night.
      hotelCost += edit.rate * rooms;
      nights.push({ night, rate: edit.rate, hotelName: edit.hotelName?.trim() || nightRow(night).hotelName });
      editedParts.push(`${countText(rooms, "room", "rooms")} × ${rupeeText(edit.rate)} on night ${night}`);
      continue;
    }
    const row = editRows.get(night) ?? nightRow(night);
    hotelCost += roomsCost(row);
    nights.push({ night, rate: averageRate(row), hotelName: edit?.hotelName?.trim() || row.hotelName });
    if (edit) {
      // A night with a picked grade names it.
      editedParts.push(`${roomsText(row)} on night ${night}, ${row.grade}`);
      continue;
    }
    const group = plainGroups.find((item) => item.row === row);
    if (group) group.count += 1;
    else plainGroups.push({ row, count: 1 });
  }
  const hotelParts: string[] = [];
  for (const group of plainGroups) {
    // A night priced as another place names that place.
    const where = group.row.place === place ? "" : ` in ${group.row.place}`;
    hotelParts.push(`${roomsText(group.row)} × ${countText(group.count, "night", "nights")}${where}`);
  }
  hotelParts.push(...editedParts);
  // A one-day trip has no night. The working still reads as its amount, 0.
  const hotelWorking = hotelParts.length > 0 ? hotelParts.join(" + ") : "0 nights";

  // Hotel only has no vehicle, so it has no vehicle count and no days of transport.
  const autoVehicleCount = transport ? Math.ceil(seats / vehicleSeats) : 0;
  const vehicleCount = transport ? (input.vehicleCount ?? autoVehicleCount) : 0;
  if (transport) {
    if (!Number.isInteger(vehicleCount) || vehicleCount < 1) {
      return { ok: false, error: "Enter the vehicles." };
    }
    if (vehicleCount > MAX_COUNT) {
      return { ok: false, error: `Enter ${MAX_COUNT} vehicles or fewer.` };
    }
  }
  const days: DayLine[] = [];
  // T-74: days whose fuel was typed, which fuel by kilometers leaves alone.
  const typedFuelDays = new Set<number>();
  for (let day = 1; transport && day <= input.days; day += 1) {
    const edit = input.dayEdits?.find((row) => row.day === day);
    if (!edit || edit.cleared) {
      days.push({
        day,
        vehicle: edit?.cleared ? "" : vehicleName,
        rent: edit?.cleared ? 0 : rent,
        fuel: edit?.cleared ? 0 : fuel,
        toll,
        cleared: Boolean(edit?.cleared),
      });
      continue;
    }
    if (edit.jeep) {
      if (edit.rent === undefined || edit.fuel === undefined || !whole(edit.rent) || !whole(edit.fuel)) {
        return { ok: false, error: "Enter the rent and fuel for the jeep on that day." };
      }
      typedFuelDays.add(day);
      days.push({ day, vehicle: "Jeep", rent: edit.rent, fuel: edit.fuel, toll, cleared: false });
      continue;
    }
    const replacement = edit.vehicle?.trim();
    if (!replacement) {
      days.push({ day, vehicle: vehicleName, rent, fuel, toll, cleared: false });
      continue;
    }
    const named = catalog.vehicles.find(
      (row) =>
        row.place === place &&
        row.startCity === tripCity &&
        row.mode === input.mode &&
        row.live &&
        vehicleKey(row.vehicle) === vehicleKey(replacement),
    );
    if (!named) {
      return { ok: false, error: "No vehicle rate is stored for that day." };
    }
    if (named.rent + named.fuel <= rent + fuel) {
      return { ok: false, error: "Choose a higher vehicle for that day." };
    }
    days.push({ day, vehicle: named.vehicle, rent: named.rent, fuel: named.fuel, toll, cleared: false });
  }
  // An Other vehicle keeps its typed fuel on every day that uses it. A higher vehicle on a day is a rate row.
  if (other) for (const day of days) if (day.vehicle === vehicleName) typedFuelDays.add(day.day);
  applyFuelByKm(days, typedFuelDays, input.days, catalog, transport ? catalog.routeKm?.find((row) => row.place === place && row.startCity === tripCity && row.mode === input.mode) : undefined);

  const activeDays = days.filter((day) => !day.cleared);
  const dailyVehicle = activeDays.reduce((sum, day) => sum + day.rent + day.fuel, 0);
  const vehicleCost = vehicleCount * (dailyVehicle + (activeDays.length > 0 ? toll : 0));
  // BR-93: "1 × Gli Car · ((8,000 rent + 0 fuel) × 5 days + 0 toll)". Days with the same vehicle and
  // amounts are counted together. A vehicle name typed for Other can hold digits, so it shows as Other.
  const baseName = other ? "Other" : vehicleName;
  const dayGroups: { vehicle: string; rent: number; fuel: number; fuelWorking: string; count: number }[] = [];
  for (const day of activeDays) {
    const name = day.vehicle === vehicleName ? baseName : day.vehicle;
    const group = dayGroups.find((row) => row.vehicle === name && row.rent === day.rent && row.fuel === day.fuel && row.fuelWorking === (day.fuelWorking ?? ""));
    if (group) group.count += 1;
    else dayGroups.push({ vehicle: name, rent: day.rent, fuel: day.fuel, fuelWorking: day.fuelWorking ?? "", count: 1 });
  }
  const daySums = dayGroups.map(
    (group) =>
      `(${rupeeText(group.rent)} rent + ${rupeeText(group.fuel)} fuel${group.fuelWorking ? ` (${group.fuelWorking})` : ""}) × ${countText(group.count, "day", "days")}${dayGroups.length > 1 ? ` ${group.vehicle}` : ""}`,
  );
  const vehicleWorking =
    dayGroups.length === 0
      ? "0 days with a vehicle"
      : `${vehicleCount} × ${dayGroups.length === 1 ? `${dayGroups[0].vehicle} · ` : ""}(${[...daySums, `${rupeeText(toll)} toll`].join(" + ")})`;
  // Hotel only has no guide (design section 5).
  const guidePrice = guidePriceFor(catalog, rules, place);
  const guideCost = transport && input.guide ? guidePrice.perDay * input.days : 0;
  // Infants are not counted for meals or breakfast.
  const mealPeople = input.adults + input.children;
  // Hotel only keeps Dinner for each night, and Lunch for the nights plus one, which are its days.
  const dinnerCost = dinner && mealRate ? mealRate.dinner * nightsCount * mealPeople : 0;
  const lunchCost = lunch && mealRate ? mealRate.lunch * mealPeople * input.days : 0;
  // BR-38: arrival breakfast is With hotel only, on a road trip longer than one day.
  const breakfastCost = choice === "with" && input.mode === "road" && input.days > 1 ? rules.breakfastPerPerson * mealPeople : 0;
  // BR-42 and BR-91: the long-route extra, such as Lahore's 5,000 per vehicle for each day after day 3.
  // It needs transport, so Hotel only has none.
  const longRouteDays = start && input.mode === "road" && start.longRouteAfterDays !== null ? Math.max(input.days - start.longRouteAfterDays, 0) : 0;
  const longRouteCost = start ? start.longRoutePerVehicleDay * longRouteDays * vehicleCount : 0;

  // BR-89: the office can leave the tickets out of an air quote. The rest of the air extras stay.
  // BR-39 and BR-41: the air extras need transport, so Hotel only has none. The sticker also needs a
  // hotel, so No hotel has no sticker.
  const tickets = input.tickets !== false;
  // T-76 (BR-143): Hotel only has no transport, so it has no entry tickets. Road and air both add them.
  const entryStops = transport ? (input.entryTickets ?? []).filter((stop) => Number.isInteger(stop.amount) && stop.amount > 0) : [];
  const entryTicketSum = entryStops.reduce((sum, stop) => sum + stop.amount, 0);
  let ticketWorking = "";
  let ticketCost = 0;
  let welcomeCost = 0;
  let entryCost = 0;
  let infantExtraCost = 0;
  let stickerCost = 0;
  if (start && input.mode === "air") {
    const ownFare = placeAirFare(catalog, place);
    const { adultFare, childFare } = airFares(catalog.air, start, rules, ownFare);
    if (tickets) {
      ticketCost =
        adultFare * input.adults +
        childFare * input.children +
        rules.lapInfantFare * input.lapInfants +
        rules.seatInfantFare * input.seatInfants;
      // The working names the fare that priced the ticket: the place's own fare (T-72), or the Islamabad ticket.
      const baseText = ownFare !== null ? `${rupeeText(ownFare)} ${place} fare` : rupeeText(catalog.air.islamabadTicket);
      const fareText = start.airExtra > 0 ? `(${baseText} + ${rupeeText(start.airExtra)} ${start.name})` : ownFare !== null ? `${rupeeText(adultFare)} (${place} fare)` : rupeeText(adultFare);
      const ticketParts: string[] = [];
      if (input.adults > 0) ticketParts.push(`${countText(input.adults, "adult", "adults")} × ${fareText}`);
      if (input.children > 0) ticketParts.push(`${countText(input.children, "child", "children")} × ${rupeeText(childFare)}`);
      if (input.lapInfants > 0) ticketParts.push(`${countText(input.lapInfants, "lap infant", "lap infants")} × ${rupeeText(rules.lapInfantFare)}`);
      if (input.seatInfants > 0) ticketParts.push(`${countText(input.seatInfants, "infant with a seat", "infants with a seat")} × ${rupeeText(rules.seatInfantFare)}`);
      ticketWorking = ticketParts.join(" + ");
    }
    welcomeCost = catalog.air.welcomePack * mealPeople;
    entryCost = catalog.air.entry * mealPeople;
    // T-76 (BR-143): when the days have a ticket, the Entry tickets line replaces the BR-39 entry.
    if (entryTicketSum > 0) entryCost = 0;
    infantExtraCost = catalog.air.infantExtra * (input.lapInfants + input.seatInfants);
    // T-55 (BR-41, sign-off row S-10): the sticker is per vehicle, not per room.
    stickerCost = withHotel ? catalog.air.sticker * vehicleCount : 0;
  }

  // T-55 (BR-27, sign-off row S-12): a jeep for each group of the line's people, counting adults and
  // children. Infants are not counted. Hotel only has no jeeps.
  const jeepCosts = catalog.jeeps
    .filter((line) => transport && line.live && line.place === place && (line.mode === "both" || line.mode === input.mode))
    .map((line) => {
      const jeeps = Math.ceil(mealPeople / line.people);
      return { label: line.label, amount: line.amount * jeeps, working: `${countText(jeeps, "jeep", "jeeps")} × ${rupeeText(line.amount)}` };
    });
  // Hotel only has no paid extras.
  const extras = transport ? (input.paidExtras ?? []).filter((extra) => extra.name.trim() && extra.amount > 0) : [];

  const people = (count: number) => countText(count, "person", "people");
  const infants = input.lapInfants + input.seatInfants;
  const lines: QuoteLine[] = [];
  if (transport) lines.push({ label: "Vehicle", amount: vehicleCost, working: vehicleWorking });
  if (withHotel) lines.push({ label: "Hotel", amount: hotelCost, working: hotelWorking });
  if (guideCost > 0) lines.push({ label: "Guide", amount: guideCost, working: `${guidePrice.text} × ${countText(input.days, "day", "days")}` });
  if (dinnerCost > 0 && mealRate) {
    lines.push({ label: "Dinner", amount: dinnerCost, working: `${people(mealPeople)} × ${rupeeText(mealRate.dinner)} × ${countText(nightsCount, "night", "nights")}` });
  }
  if (lunchCost > 0 && mealRate) {
    lines.push({ label: "Lunch", amount: lunchCost, working: `${people(mealPeople)} × ${rupeeText(mealRate.lunch)} × ${countText(input.days, "day", "days")}` });
  }
  if (breakfastCost > 0) lines.push({ label: "Arrival breakfast", amount: breakfastCost, working: `${people(mealPeople)} × ${rupeeText(rules.breakfastPerPerson)}` });
  if (start && longRouteCost > 0) {
    lines.push({
      label: `${start.name} road extra`,
      amount: longRouteCost,
      working: `${rupeeText(start.longRoutePerVehicleDay)} × ${countText(longRouteDays, "day", "days")} after day ${start.longRouteAfterDays} × ${countText(vehicleCount, "vehicle", "vehicles")}`,
    });
  }
  if (ticketCost > 0) lines.push({ label: "Air tickets", amount: ticketCost, working: ticketWorking });
  if (welcomeCost > 0) lines.push({ label: "Welcome pack", amount: welcomeCost, working: `${people(mealPeople)} × ${rupeeText(catalog.air.welcomePack)}` });
  if (entryCost > 0) lines.push({ label: "Entry", amount: entryCost, working: `${people(mealPeople)} × ${rupeeText(catalog.air.entry)}` });
  if (entryTicketSum > 0) {
    const parts = entryStops.map((stop) => `${stop.name} ${rupeeText(stop.amount)}`).join(" + ");
    lines.push({
      label: "Entry tickets",
      amount: entryTicketSum * mealPeople,
      working: `${entryStops.length > 1 ? `${parts} = ${rupeeText(entryTicketSum)}` : parts} × ${people(mealPeople)}`,
    });
  }
  if (infantExtraCost > 0) lines.push({ label: "Infant extra", amount: infantExtraCost, working: `${countText(infants, "infant", "infants")} × ${rupeeText(catalog.air.infantExtra)}` });
  if (stickerCost > 0) lines.push({ label: "Sticker", amount: stickerCost, working: `${countText(vehicleCount, "vehicle", "vehicles")} × ${rupeeText(catalog.air.sticker)}` });
  for (const jeep of jeepCosts) lines.push(jeep);
  for (const extra of extras) lines.push({ label: extra.name.trim(), amount: extra.amount, working: `${rupeeText(extra.amount)} added by staff` });

  // A package with neither a hotel nor other services is refused, so No hotel needs a line above 0.
  if (choice === "none" && !lines.some((line) => line.amount > 0)) {
    return { ok: false, error: "No hotel needs at least one other service. Keep a vehicle on one day, or add a service." };
  }

  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
  // T-73 (BR-140): the margin a staff member sent, then the margin of the season of the travel date, then the
  // saved margin in BR-22. A season with no margin of its own, a date in no season, and no date use BR-22.
  const season = seasonFor(input.travelDate, catalog.seasonPlans ?? []);
  const margin = input.seasonPercent ?? season?.margin ?? catalog.seasonPercent;
  if (!isMarginPercent(margin)) {
    return { ok: false, error: "The profit margin is a whole number from 0 to 100." };
  }
  const profit = Math.round((subtotal * margin) / 100);
  const averageNightly = nightsCount > 0 ? nights.reduce((sum, night) => sum + night.rate, 0) / nightsCount : 0;
  const twins = catalog.hotels.filter((row) => row.place === place && row.startCity === hotelCity);
  let averageGrade = "";
  let nearestGrade = false;
  if (twins.length > 0 && nightsCount > 0) {
    const exact = twins.find((row) => row.twin === averageNightly);
    if (exact) {
      averageGrade = exact.grade;
    } else {
      const nearest = twins.reduce((best, row) =>
        Math.abs(row.twin - averageNightly) < Math.abs(best.twin - averageNightly) ? row : best,
      );
      averageGrade = nearest.grade;
      nearestGrade = true;
    }
  }

  return {
    ok: true,
    hotelChoice: choice,
    subtotal,
    profit,
    total: subtotal + profit,
    seasonPercent: margin,
    seasonName: season?.name ?? null,
    nights,
    days,
    lines,
    averageNightly,
    averageGrade,
    nearestGrade,
    vehicleCount,
    rooms,
    autoVehicleCount,
    autoRooms,
    vehicleName,
    hotelName: hotel ? nights[0]?.hotelName || hotel.hotelName : "",
  };
}

export type QuoteOptions = {
  // The start cities for each travel mode, in the stored order.
  startCities: Record<TripMode, string[]>;
  // For each travel mode and start city, the places that can be quoted, by name.
  places: Record<TripMode, Record<string, string[]>>;
  // T-37h (design section 5): the places Hotel only offers, which have an offered hotel rate row for
  // Islamabad road or for Air.
  hotelOnly: string[];
};

type OfferedHotel = Pick<HotelRateRow, "place" | "startCity" | "offered">;
type LiveVehicle = Pick<VehicleRateRow, "place" | "startCity" | "live"> & { mode: string };
type OfferedStart = Pick<StartCityRow, "name" | "road" | "air">;

// BR-90 and BR-91: what the office Quote screen offers. A start city is offered for the travel modes
// it starts. A place is offered for a travel mode and start city only when it has an offered hotel
// rate and a live vehicle rate for them, so a place with hotel rates only is not a trip on its own.
// Air rates are stored under one start city, so every air start city offers the same places.
export function quoteOptions(hotels: OfferedHotel[], vehicles: LiveVehicle[], startCities: OfferedStart[]): QuoteOptions {
  const options: QuoteOptions = { startCities: { road: [], air: [] }, places: { road: {}, air: {} }, hotelOnly: [] };
  for (const mode of ["road", "air"] as const) {
    for (const start of startCities) {
      if (!start[mode]) continue;
      const city = mode === "air" ? AIR_RATE_CITY : start.name;
      const hotelPlaces = new Set(hotels.filter((row) => row.offered && row.startCity === city).map((row) => row.place));
      const places = new Set(vehicles.filter((row) => row.live && row.mode === mode && row.startCity === city && hotelPlaces.has(row.place)).map((row) => row.place));
      options.startCities[mode].push(start.name);
      options.places[mode][start.name] = [...places].sort((a, b) => a.localeCompare(b));
    }
  }
  const hotelOnly = new Set(hotels.filter((row) => row.offered && (row.startCity === HOTEL_ONLY_CITY || row.startCity === AIR_RATE_CITY)).map((row) => row.place));
  options.hotelOnly = [...hotelOnly].sort((a, b) => a.localeCompare(b));
  return options;
}
