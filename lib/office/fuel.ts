import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelRates, jeepLines, routeKm, startCities, vehicleFuel, vehicleRates } from "@/lib/db/schema";
import { can } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session";
import { forbidden, type ActionResult } from "@/lib/http/result";
import { recordActivity } from "@/lib/office/activity";
import { AIR_RATE_CITY, findStartCity, vehicleKey } from "@/lib/quote";

// T-74 (BR-141, BR-150): the Fuel tab, which holds the vehicles' fuel and the routes' kilometers. Owner and
// Manager only, which is the rates permission. Each save writes one activity row.
// The same lock as the place and start city saves in lib/office/rates.ts (RATE_NAMES_LOCK), so a route save
// and a rename run one after the other.
const RATE_NAMES_LOCK = 4801;

export const KM_MAX = 99_999;
const NAME_MAX = 100;

// 0.1 to 99.9, with at most one decimal.
export function readKmPerLiter(value: FormDataEntryValue | null): { ok: true; value: number } | { ok: false; error: string } {
  const text = String(value ?? "").trim();
  if (!/^\d{1,3}(\.\d)?$/.test(text)) return { ok: false, error: "Enter the kilometers per liter as a number such as 14 or 7.5." };
  const number = Number(text);
  if (number < 0.1 || number > 99.9) return { ok: false, error: "Enter kilometers per liter from 0.1 to 99.9." };
  return { ok: true, value: number };
}

// A whole number of kilometers from 0 to 99,999.
export function readKm(value: FormDataEntryValue | null, label: string): { ok: true; value: number } | { ok: false; error: string } {
  const text = String(value ?? "").trim();
  if (!/^\d{1,6}$/.test(text)) return { ok: false, error: `Enter ${label} as a whole number of kilometers.` };
  const number = Number(text);
  if (number > KM_MAX) return { ok: false, error: `Enter ${label} of 99,999 kilometers or less.` };
  return { ok: true, value: number };
}

// A fuel price per liter: a whole number above 0, within BR-70. Blank is null, which turns fuel by
// kilometers off. A field that was not sent is undefined, so a save from before T-74 keeps the stored price.
export function readFuelPrice(value: FormDataEntryValue | null, label: string): { ok: true; value: number | null | undefined } | { ok: false; error: string } {
  if (value === null) return { ok: true, value: undefined };
  const text = String(value).trim();
  if (!text) return { ok: true, value: null };
  if (!/^\d+$/.test(text)) return { ok: false, error: `Enter the ${label} price as a whole number of rupees, or leave it blank.` };
  const number = Number(text);
  if (number < 1) return { ok: false, error: `Enter a ${label} price above 0, or leave it blank.` };
  if (number > 10_000_000) return { ok: false, error: `Enter a ${label} price of 10,000,000 rupees or less.` };
  return { ok: true, value: number };
}

function readName(value: FormDataEntryValue | null, label: string): { ok: true; name: string } | { ok: false; error: string } {
  const name = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: `Enter ${label}.` };
  if (name.length > NAME_MAX) return { ok: false, error: `Enter ${label} of ${NAME_MAX} characters or less.` };
  return { ok: true, name };
}

// Add a vehicle's fuel, or change it. The vehicle is stored as vehicleKey makes it, so Prado and Parado are one.
export async function saveVehicleFuelAs(actor: SessionUser, formData: FormData): Promise<ActionResult> {
  if (!can(actor, "rates.edit")) return forbidden("You cannot change the fuel.");
  const name = readName(formData.get("vehicle"), "the vehicle");
  if (!name.ok) return name;
  const key = vehicleKey(name.name);
  const fuel = String(formData.get("fuel") ?? "").trim();
  if (fuel !== "petrol" && fuel !== "diesel") return { ok: false, error: "Choose petrol or diesel." };
  const perLiter = readKmPerLiter(formData.get("kmPerLiter"));
  if (!perLiter.ok) return perLiter;
  return db.transaction(async (tx): Promise<ActionResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(${RATE_NAMES_LOCK})`);
    const [existing] = await tx.select({ vehicle: vehicleFuel.vehicle }).from(vehicleFuel).where(eq(vehicleFuel.vehicle, key)).limit(1);
    await tx
      .insert(vehicleFuel)
      .values({ vehicle: key, fuel, kmPerLiter: perLiter.value })
      .onConflictDoUpdate({ target: vehicleFuel.vehicle, set: { fuel, kmPerLiter: perLiter.value } });
    await recordActivity(tx, actor, {
      kind: "vehicle_fuel",
      recordId: key,
      text: `${existing ? "Saved" : "Added"} fuel for ${key}, ${fuel}, ${perLiter.value} km per liter`,
    });
    return { ok: true, message: existing ? "Vehicle fuel saved." : "Vehicle fuel added." };
  });
}

export async function deleteVehicleFuelAs(actor: SessionUser, formData: FormData): Promise<ActionResult> {
  if (!can(actor, "rates.edit")) return forbidden("You cannot change the fuel.");
  const key = vehicleKey(String(formData.get("vehicle") ?? ""));
  if (!key) return { ok: false, error: "That vehicle was not found." };
  return db.transaction(async (tx): Promise<ActionResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(${RATE_NAMES_LOCK})`);
    const [row] = await tx.delete(vehicleFuel).where(eq(vehicleFuel.vehicle, key)).returning({ vehicle: vehicleFuel.vehicle });
    if (!row) return { ok: false, error: "That vehicle was not found." };
    await recordActivity(tx, actor, { kind: "vehicle_fuel", recordId: key, text: `Deleted fuel for ${key}` });
    return { ok: true, message: "Vehicle fuel deleted." };
  });
}

// The route's key from the form. An air route's start city is Air. A road route starts from a start city that
// starts road trips. The place must be a rate place (BR-90), matched without regard to case.
async function readRouteKey(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], formData: FormData): Promise<{ ok: true; place: string; startCity: string; mode: "road" | "air" } | { ok: false; error: string }> {
  const place = readName(formData.get("place"), "the place");
  if (!place.ok) return place;
  const mode = String(formData.get("mode") ?? "").trim();
  if (mode !== "road" && mode !== "air") return { ok: false, error: "Choose road or air." };
  const [hotels, vehicles, jeeps] = await Promise.all([
    tx.selectDistinct({ place: hotelRates.place }).from(hotelRates),
    tx.selectDistinct({ place: vehicleRates.place }).from(vehicleRates),
    tx.selectDistinct({ place: jeepLines.place }).from(jeepLines),
  ]);
  const known = [...hotels, ...vehicles, ...jeeps].map((row) => row.place).find((row) => row.toLowerCase() === place.name.toLowerCase());
  if (!known) return { ok: false, error: "That place was not found. Choose a place that has rates." };
  if (mode === "air") return { ok: true, place: known, startCity: AIR_RATE_CITY, mode };
  const cities = await tx.select().from(startCities);
  const start = findStartCity(cities, String(formData.get("startCity") ?? ""));
  if (!start || !start.road) return { ok: false, error: "Choose a start city that starts road trips." };
  return { ok: true, place: known, startCity: start.name, mode };
}

function routeText(row: { place: string; startCity: string; mode: string }) {
  return `${row.place} from ${row.startCity}, ${row.mode}`;
}

// Add a route's kilometers, or change them. A route is a place, a start city, and road or air.
export async function saveRouteKmAs(actor: SessionUser, formData: FormData): Promise<ActionResult> {
  if (!can(actor, "rates.edit")) return forbidden("You cannot change the fuel.");
  const out = readKm(formData.get("outAndBack"), "the kilometers out and back");
  if (!out.ok) return out;
  const middle = readKm(String(formData.get("perMiddleDay") ?? "").trim() === "" ? "0" : formData.get("perMiddleDay"), "the kilometers for each middle day");
  if (!middle.ok) return middle;
  return db.transaction(async (tx): Promise<ActionResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(${RATE_NAMES_LOCK})`);
    const key = await readRouteKey(tx, formData);
    if (!key.ok) return key;
    const [existing] = await tx
      .select({ place: routeKm.place })
      .from(routeKm)
      .where(and(eq(routeKm.place, key.place), eq(routeKm.startCity, key.startCity), eq(routeKm.mode, key.mode)))
      .limit(1);
    await tx
      .insert(routeKm)
      .values({ place: key.place, startCity: key.startCity, mode: key.mode, outAndBack: out.value, perMiddleDay: middle.value })
      .onConflictDoUpdate({ target: [routeKm.place, routeKm.startCity, routeKm.mode], set: { outAndBack: out.value, perMiddleDay: middle.value } });
    await recordActivity(tx, actor, {
      kind: "route_km",
      text: `${existing ? "Saved" : "Added"} route kilometers ${routeText(key)}, ${out.value} out and back, ${middle.value} a middle day`,
    });
    return { ok: true, message: existing ? "Route saved." : "Route added." };
  });
}

export async function deleteRouteKmAs(actor: SessionUser, formData: FormData): Promise<ActionResult> {
  if (!can(actor, "rates.edit")) return forbidden("You cannot change the fuel.");
  const place = String(formData.get("place") ?? "").trim();
  const startCity = String(formData.get("startCity") ?? "").trim();
  const mode = String(formData.get("mode") ?? "").trim();
  if (!place || !startCity || (mode !== "road" && mode !== "air")) return { ok: false, error: "That route was not found." };
  return db.transaction(async (tx): Promise<ActionResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(${RATE_NAMES_LOCK})`);
    const [row] = await tx
      .delete(routeKm)
      .where(and(eq(routeKm.place, place), eq(routeKm.startCity, startCity), eq(routeKm.mode, mode)))
      .returning({ place: routeKm.place });
    if (!row) return { ok: false, error: "That route was not found." };
    await recordActivity(tx, actor, { kind: "route_km", text: `Deleted route kilometers ${routeText({ place, startCity, mode })}` });
    return { ok: true, message: "Route deleted." };
  });
}
