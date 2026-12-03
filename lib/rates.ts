import { asc } from "drizzle-orm";
import { isHalfHour, STOP_LIMITS } from "@/lib/package";
import { db } from "@/lib/db";
import { airExtras, guideRates, hotelRates, jeepLines, mealRates, placeAirFares, pricingRules, routeKm, seasonPlans, seasons, startCities, vehicleFuel, vehicleRates } from "@/lib/db/schema";
import {
  DEFAULT_MARGIN,
  GUEST_GRADES,
  isMarginPercent,
  type GuestGrade,
  type NightEdit,
  type HotelRateRow,
  type JeepLineRow,
  type MarginPercent,
  type PricingRules,
  type RateCatalog,
  type StartCityRow,
  type TripMode,
  type VehicleRateRow,
} from "@/lib/quote";
import type { SeasonPlan } from "@/lib/seasons";

const MONEY_MAX = 10_000_000;

export function readAmount(raw: string): { ok: true; amount: number } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text) return { ok: false, error: "Enter an amount." };
  if (text.startsWith("-")) return { ok: false, error: "Enter an amount that is not negative." };
  if (!/^\d+$/.test(text)) return { ok: false, error: "Enter a number." };
  const amount = Number(text);
  if (amount > MONEY_MAX) return { ok: false, error: "Enter an amount of 10,000,000 rupees or less." };
  return { ok: true, amount };
}

export function readCount(raw: string, label: string, max: number): { ok: true; count: number } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text) return { ok: false, error: `Enter ${label}.` };
  if (text.startsWith("-")) return { ok: false, error: `Enter ${label} that is not negative.` };
  if (!/^\d+$/.test(text)) return { ok: false, error: `Enter a number for ${label}.` };
  const count = Number(text);
  if (count > max) return { ok: false, error: `Enter ${label} of ${max} or less.` };
  return { ok: true, count };
}

// T-37h (design section 5): Hotel only asks for the nights, from 1 to 59. Its days are the nights plus
// one, as a saved Hotel only quote keeps them.
export function readHotelOnlyDays(raw: string): { ok: true; count: number } | { ok: false; error: string } {
  const nights = readCount(raw, "the nights", 59);
  if (!nights.ok) return nights;
  if (nights.count < 1) return { ok: false, error: "Hotel only needs at least one night." };
  return { ok: true, count: nights.count + 1 };
}

// T-37h (BR-46, BR-84): one night of Change per night, with a guest grade or a typed rate, and a hotel
// name. A night already in the list is refused. buildQuote checks that the grade has a rate row.
export function readNightEdit(
  night: string,
  grade: string,
  rate: string,
  hotelName: string,
  earlier: NightEdit[],
): { ok: true; edit: NightEdit } | { ok: false; error: string } {
  const number = readCount(night, "the night", 59);
  if (!number.ok) return number;
  if (number.count < 1) return { ok: false, error: "Enter a night from 1." };
  if (earlier.some((edit) => edit.night === number.count)) return { ok: false, error: `Night ${number.count} is changed twice.` };
  const name = hotelName.trim();
  if (grade.trim()) {
    if (!GUEST_GRADES.includes(grade.trim() as GuestGrade)) return { ok: false, error: `Choose Deluxe, Executive, Luxury, or Ultra Luxury for night ${number.count}.` };
    return { ok: true, edit: { night: number.count, grade: grade.trim(), hotelName: name } };
  }
  if (!rate.trim()) return { ok: false, error: `Choose a grade or type a rate for night ${number.count}.` };
  const amount = readAmount(rate);
  if (!amount.ok) return { ok: false, error: `${amount.error} That is the rate for night ${number.count}.` };
  return { ok: true, edit: { night: number.count, rate: amount.amount, hotelName: name } };
}

// The saved margin, read as stored. The starting value is used only when no row is saved yet.
function savedMargin(stored: number | undefined): MarginPercent {
  return isMarginPercent(stored) ? stored : DEFAULT_MARGIN;
}

function toRules(row: typeof pricingRules.$inferSelect | undefined): PricingRules | null {
  if (!row) return null;
  return {
    guidePerDay: row.guidePerDay,
    breakfastPerPerson: row.breakfastPerPerson,
    childFarePercent: row.childFarePercent,
    lapInfantFare: row.lapInfantFare,
    seatInfantFare: row.seatInfantFare,
    peoplePerRoom: row.peoplePerRoom,
  };
}

// T-73 (BR-139): the season plans in the order the office set, the oldest first among equals.
async function seasonPlanRows(): Promise<SeasonPlan[]> {
  return db.select().from(seasonPlans).orderBy(asc(seasonPlans.sortOrder), asc(seasonPlans.id));
}

// The start cities in the order the office set, the oldest first among equals.
function startCityRows() {
  return db.select().from(startCities).orderBy(asc(startCities.sortOrder), asc(startCities.id));
}

function toStartCity(row: typeof startCities.$inferSelect): StartCityRow {
  return {
    name: row.name,
    road: row.road,
    air: row.air,
    airExtra: row.airExtra,
    longRouteAfterDays: row.longRouteAfterDays,
    longRoutePerVehicleDay: row.longRoutePerVehicleDay,
  };
}

export async function loadCatalog(): Promise<RateCatalog> {
  const [hotels, vehicles, airRows, jeeps, seasonRows, ruleRows, meals, cities, plans, fuels, routes, guides, fares] = await Promise.all([
    db.select().from(hotelRates).orderBy(asc(hotelRates.place), asc(hotelRates.grade)),
    db.select().from(vehicleRates).orderBy(asc(vehicleRates.place), asc(vehicleRates.vehicle)),
    db.select().from(airExtras).limit(1),
    db.select().from(jeepLines).orderBy(asc(jeepLines.place)),
    db.select().from(seasons).limit(1),
    db.select().from(pricingRules).orderBy(asc(pricingRules.id)).limit(1),
    db.select().from(mealRates).orderBy(asc(mealRates.id)),
    startCityRows(),
    seasonPlanRows(),
    // T-74 (BR-141): the vehicles' fuel and the routes' kilometers.
    db.select().from(vehicleFuel).orderBy(asc(vehicleFuel.vehicle)),
    db.select().from(routeKm).orderBy(asc(routeKm.place), asc(routeKm.startCity), asc(routeKm.mode)),
    // T-75 (BR-142): the places' own guide prices.
    db.select().from(guideRates).orderBy(asc(guideRates.place)),
    // T-72 (BR-137): the places' own air fares.
    db.select().from(placeAirFares).orderBy(asc(placeAirFares.place)),
  ]);
  const air = airRows[0];
  const margin = savedMargin(seasonRows[0]?.percent);
  return {
    hotels: hotels.map(toHotel),
    vehicles: vehicles.map(toVehicle),
    air: {
      islamabadTicket: air?.islamabadTicket ?? 0,
      welcomePack: air?.welcomePack ?? 0,
      entry: air?.entry ?? 0,
      infantExtra: air?.infantExtra ?? 0,
      sticker: air?.sticker ?? 0,
    },
    startCities: cities.map(toStartCity),
    jeeps: jeeps.map(toJeep),
    seasonPercent: margin,
    seasonPlans: plans,
    rules: toRules(ruleRows[0]),
    meals: meals.map((row) => ({ grade: row.grade, dinner: row.dinner, lunch: row.lunch })),
    vehicleFuel: fuels.map((row) => ({ vehicle: row.vehicle, fuel: row.fuel === "diesel" ? "diesel" as const : "petrol" as const, kmPerLiter: row.kmPerLiter })),
    routeKm: routes.map((row) => ({ place: row.place, startCity: row.startCity, mode: row.mode === "air" ? "air" as const : "road" as const, outAndBack: row.outAndBack, perMiddleDay: row.perMiddleDay })),
    guideRates: guides.map((row) => ({ place: row.place, perDay: row.perDay })),
    airFares: fares.map((row) => ({ place: row.place, fare: row.fare })),
    petrolPerLiter: ruleRows[0]?.petrolPerLiter ?? null,
    dieselPerLiter: ruleRows[0]?.dieselPerLiter ?? null,
  };
}

function toHotel(row: typeof hotelRates.$inferSelect): HotelRateRow {
  return {
    place: row.place,
    startCity: row.startCity,
    grade: row.grade,
    twin: row.twin,
    triple: row.triple,
    hotelName: row.hotelName,
    offered: row.offered,
  };
}

function toVehicle(row: typeof vehicleRates.$inferSelect): VehicleRateRow {
  return {
    place: row.place,
    startCity: row.startCity,
    mode: row.mode === "air" ? "air" : "road",
    vehicle: row.vehicle,
    rent: row.rent,
    fuel: row.fuel,
    toll: row.toll,
    seats: row.seats,
    live: row.live,
  };
}

function toJeep(row: typeof jeepLines.$inferSelect): JeepLineRow {
  const mode: TripMode | "both" = row.mode === "air" || row.mode === "both" ? row.mode : "road";
  return {
    place: row.place,
    mode,
    label: row.label,
    people: row.people,
    amount: row.amount,
    live: row.live,
  };
}

// The Air extras tab row. The Lahore and Karachi adds stay in the table but are read from the start
// cities from T-48, so the tab does not show them.
function airDeskRow(row: typeof airExtras.$inferSelect) {
  return {
    id: row.id,
    islamabadTicket: row.islamabadTicket,
    welcomePack: row.welcomePack,
    entry: row.entry,
    infantExtra: row.infantExtra,
    sticker: row.sticker,
  };
}

export async function loadRateDesk() {
  const [hotels, vehicles, airRows, jeeps, seasonRows, ruleRows, meals, cities, plans, fuels, routes, guides, fares] = await Promise.all([
    db.select().from(hotelRates).orderBy(asc(hotelRates.place), asc(hotelRates.startCity), asc(hotelRates.grade)),
    // The id last keeps rows with the same place and vehicle in a steady order after a save.
    db.select().from(vehicleRates).orderBy(asc(vehicleRates.place), asc(vehicleRates.vehicle), asc(vehicleRates.id)),
    db.select().from(airExtras).limit(1),
    db.select().from(jeepLines).orderBy(asc(jeepLines.id)),
    db.select().from(seasons).limit(1),
    db.select().from(pricingRules).orderBy(asc(pricingRules.id)).limit(1),
    db.select().from(mealRates).orderBy(asc(mealRates.id)),
    startCityRows(),
    seasonPlanRows(),
    // T-74 (BR-141): the vehicles' fuel and the routes' kilometers.
    db.select().from(vehicleFuel).orderBy(asc(vehicleFuel.vehicle)),
    db.select().from(routeKm).orderBy(asc(routeKm.place), asc(routeKm.startCity), asc(routeKm.mode)),
    // T-75 (BR-142): the places' own guide prices.
    db.select().from(guideRates).orderBy(asc(guideRates.place)),
    // T-72 (BR-137): the places' own air fares.
    db.select().from(placeAirFares).orderBy(asc(placeAirFares.place)),
  ]);
  return {
    hotels,
    vehicles,
    air: airRows[0] ? airDeskRow(airRows[0]) : null,
    startCities: cities,
    jeeps,
    seasonPercent: savedMargin(seasonRows[0]?.percent),
    seasonPlans: plans,
    rules: ruleRows[0] ?? null,
    meals,
    vehicleFuel: fuels,
    routeKm: routes,
    guideRates: guides,
    airFares: fares,
  };
}

// T-70 (BR-132): hours are typed as numbers such as 1.5, from 0 to 16 in half hours. A field that was not
// sent is left out (null), so a save from before T-70 keeps working. A field sent blank or wrong is refused.
export function readHours(value: FormDataEntryValue | null, label: string): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === null) return { ok: true, value: null };
  const text = String(value).trim();
  if (!/^\d{1,2}(\.\d)?$/.test(text) || !isHalfHour(Number(text))) {
    return { ok: false, error: `Enter ${label} from 0 to ${STOP_LIMITS.maxHours}, in half hours, such as 1.5.` };
  }
  return { ok: true, value: Number(text) };
}
