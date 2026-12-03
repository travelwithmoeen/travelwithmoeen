import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { dayPlans, dayPlanStops, packageOptions, placeHotelNames, pricingRules } from "@/lib/db/schema";
import { can } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session";
import { forbidden, type ActionResult } from "@/lib/http/result";
import { recordActivity } from "@/lib/office/activity";
import { lockRateNames, ratePlaces, type Transaction } from "@/lib/office/rates";
import { readAmount, readHours } from "@/lib/rates";
import { readRecordId } from "@/lib/office/record-id";
import { DAY_PLAN_LIMITS, DEFAULT_COMFORT_HOURS, DAY_PLAN_PART_LABELS, DAY_PLAN_PARTS, STOP_LIMITS, type DayPlanPart, type DayPlanRow, type DayPlanSection, type DayPlanStop } from "@/lib/package";
import { GUEST_GRADES } from "@/lib/quote";

// T-58 (BR-105, BR-111, BR-116, design section 15): the day plans of each rate place and its
// hotel-names lines. Owner and Manager only, through the rates permission. Each save writes one
// activity row in area rates.

export type Read<T> = { ok: true; value: T } | { ok: false; error: string };

export function oneLine(value: FormDataEntryValue | null) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function readLine(value: FormDataEntryValue | null, label: string, max: number, required = true): Read<string> {
  const text = oneLine(value);
  if (!text && required) return { ok: false, error: `Enter ${label}.` };
  if (text.length > max) return { ok: false, error: `Enter ${label} of ${max} characters or less.` };
  return { ok: true, value: text };
}

function isPart(value: string): value is DayPlanPart {
  return (DAY_PLAN_PARTS as readonly string[]).includes(value);
}

function partLabel(part: DayPlanPart) {
  return DAY_PLAN_PART_LABELS[part].toLowerCase();
}

// The labelled paragraphs, from the sectionLabel and sectionText fields in order. A pair left blank
// is dropped. A paragraph keeps its line breaks.
function readSections(formData: FormData): Read<DayPlanSection[]> {
  const labels = formData.getAll("sectionLabel");
  const texts = formData.getAll("sectionText");
  if (labels.length !== texts.length) return { ok: false, error: "Send the form again." };
  const sections: DayPlanSection[] = [];
  for (let index = 0; index < labels.length; index += 1) {
    const label = oneLine(labels[index]);
    const text = String(texts[index] ?? "")
      .replace(/\r\n?/g, "\n")
      .trim();
    if (!label && !text) continue;
    if (!label) return { ok: false, error: `Enter a label for paragraph ${index + 1}, such as Morning.` };
    if (!text) return { ok: false, error: `Enter the text of the ${label} paragraph.` };
    if (label.length > DAY_PLAN_LIMITS.label) return { ok: false, error: `Enter a label of ${DAY_PLAN_LIMITS.label} characters or less.` };
    if (text.length > DAY_PLAN_LIMITS.text) return { ok: false, error: `Enter a paragraph of ${DAY_PLAN_LIMITS.text.toLocaleString("en-US")} characters or less.` };
    sections.push({ label, text });
  }
  if (sections.length > DAY_PLAN_LIMITS.sections) return { ok: false, error: `A day can have up to ${DAY_PLAN_LIMITS.sections} paragraphs.` };
  return { ok: true, value: sections };
}

type DayFields = { title: string; overnight: string; pricePlace: string | null; sections: DayPlanSection[]; driveHours?: number };

// The fields of a day. "Priced as" is blank for the quote's own place, or one of the rate places.
function readDay(formData: FormData, places: string[]): Read<DayFields> {
  const title = readLine(formData.get("title"), "the day title", DAY_PLAN_LIMITS.title);
  if (!title.ok) return title;
  const overnight = readLine(formData.get("overnight"), "the overnight place", DAY_PLAN_LIMITS.overnight);
  if (!overnight.ok) return overnight;
  const pricedText = oneLine(formData.get("pricePlace"));
  if (pricedText && !places.includes(pricedText)) return { ok: false, error: "Choose a rate place to price the night at, or leave it blank." };
  const sections = readSections(formData);
  if (!sections.ok) return sections;
  const drive = readHours(formData.get("driveHours"), "the drive hours");
  if (!drive.ok) return drive;
  return {
    ok: true,
    value: { title: title.value, overnight: overnight.value, pricePlace: pricedText || null, sections: sections.value, ...(drive.value === null ? {} : { driveHours: drive.value }) },
  };
}

export function toDayPlanRow(row: typeof dayPlans.$inferSelect, stops: DayPlanStop[] = []): DayPlanRow {
  return {
    id: row.id,
    place: row.place,
    part: row.part,
    position: row.position,
    title: row.title,
    overnight: row.overnight,
    pricePlace: row.pricePlace,
    sections: row.sections,
    driveHours: row.driveHours,
    stops,
  };
}

// T-70: the day plans of a place, each with its stops in order.
export async function dayPlanRowsFor(reader: typeof db | Transaction, rows: (typeof dayPlans.$inferSelect)[]): Promise<DayPlanRow[]> {
  const stops =
    rows.length === 0
      ? []
      : await reader
          .select()
          .from(dayPlanStops)
          .where(inArray(dayPlanStops.dayPlanId, rows.map((row) => row.id)))
          .orderBy(asc(dayPlanStops.position), asc(dayPlanStops.id));
  return rows.map((row) =>
    toDayPlanRow(
      row,
      stops.filter((stop) => stop.dayPlanId === row.id).map((stop) => ({ id: stop.id, name: stop.name, hours: stop.hours, extra: stop.extra, ticket: stop.ticket })),
    ),
  );
}

async function partDays(reader: typeof db | Transaction, place: string, part: DayPlanPart) {
  return reader
    .select()
    .from(dayPlans)
    .where(and(eq(dayPlans.place, place), eq(dayPlans.part, part)))
    .orderBy(asc(dayPlans.position), asc(dayPlans.id));
}

export type DayPlanDesk = {
  places: string[];
  place: string | null;
  days: DayPlanRow[];
  hotelNames: { grade: string; names: string }[];
  // T-70 (BR-133): a day over this many hours shows Long day.
  comfortHours: number;
  // T-59: the options that swap to a day, by day id. Such a day only appears in packages with one of
  // them ticked, so the screen says so.
  swapOptions: Record<number, string[]>;
};

// GET /api/office/day-plans: the rate places, and the days and hotel-names lines of the place asked
// for, or of the first place.
export async function loadDayPlansAs(actor: SessionUser, asked: string | null) {
  if (!can(actor, "rates.edit")) return forbidden("You cannot read the day plans.");
  const places = (await ratePlaces()).sort((a, b) => a.localeCompare(b));
  const place = asked ? (places.find((name) => name === asked) ?? null) : (places[0] ?? null);
  if (asked && !place) return { ok: false as const, error: "That place was not found." };
  const [rules] = await db.select({ comfortHours: pricingRules.comfortHours }).from(pricingRules).orderBy(asc(pricingRules.id)).limit(1);
  const desk: DayPlanDesk = { places, place, days: [], hotelNames: [], comfortHours: rules?.comfortHours ?? DEFAULT_COMFORT_HOURS, swapOptions: {} };
  if (place) {
    const [days, names, options] = await Promise.all([
      db.select().from(dayPlans).where(eq(dayPlans.place, place)).orderBy(asc(dayPlans.part), asc(dayPlans.position), asc(dayPlans.id)),
      db.select().from(placeHotelNames).where(eq(placeHotelNames.place, place)),
      db.select({ name: packageOptions.name, swapTo: packageOptions.swapTo }).from(packageOptions).orderBy(asc(packageOptions.sortOrder), asc(packageOptions.id)),
    ]);
    desk.days = await dayPlanRowsFor(db, days);
    for (const option of options) {
      if (option.swapTo !== null && days.some((day) => day.id === option.swapTo)) (desk.swapOptions[option.swapTo] ??= []).push(option.name);
    }
    desk.hotelNames = GUEST_GRADES.map((grade) => ({ grade, names: names.find((row) => row.grade === grade)?.names ?? "" }));
  }
  return { ok: true as const, desk };
}

async function addDay(tx: Transaction, actor: SessionUser, formData: FormData, places: string[]): Promise<ActionResult> {
  const place = oneLine(formData.get("place"));
  if (!places.includes(place)) return { ok: false, error: "That place was not found." };
  const part = String(formData.get("part") ?? "");
  if (!isPart(part)) return { ok: false, error: "Choose a part of the trip." };
  const day = readDay(formData, places);
  if (!day.ok) return day;
  const current = await partDays(tx, place, part);
  if (current.length >= DAY_PLAN_LIMITS.daysPerPart) return { ok: false, error: `A part can have up to ${DAY_PLAN_LIMITS.daysPerPart} days.` };
  const position = (current.at(-1)?.position ?? -1) + 1;
  const [row] = await tx
    .insert(dayPlans)
    .values({ place, part, position, ...day.value })
    .returning({ id: dayPlans.id });
  if (!row) return { ok: false, error: "The day could not be added." };
  await recordActivity(tx, actor, { kind: "day_plan", recordId: row.id, text: `Added day ${day.value.title} to ${place}, ${partLabel(part)}` });
  return { ok: true, message: `Day added: ${day.value.title}.` };
}

async function findDay(tx: Transaction, formData: FormData) {
  const id = readRecordId(formData.get("id"));
  if (id === null) return null;
  const [row] = await tx.select().from(dayPlans).where(eq(dayPlans.id, id)).limit(1);
  return row ?? null;
}

async function updateDay(tx: Transaction, actor: SessionUser, formData: FormData, places: string[]): Promise<ActionResult> {
  const row = await findDay(tx, formData);
  if (!row) return { ok: false, error: "That day was not found." };
  const day = readDay(formData, places);
  if (!day.ok) return day;
  await tx.update(dayPlans).set(day.value).where(eq(dayPlans.id, row.id));
  // T-59: an option that swaps this middle day for one of the same place follows its new title, so the
  // swap keeps working. The option itself is not a separate save, so it writes no row of its own.
  if (row.part === "middle" && day.value.title !== row.title) {
    const swaps = await tx.select({ id: packageOptions.id, swapTo: packageOptions.swapTo }).from(packageOptions).where(eq(packageOptions.swapFrom, row.title));
    const placeDays = new Set((await tx.select({ id: dayPlans.id }).from(dayPlans).where(eq(dayPlans.place, row.place))).map((plan) => plan.id));
    for (const option of swaps) {
      if (option.swapTo !== null && placeDays.has(option.swapTo)) await tx.update(packageOptions).set({ swapFrom: day.value.title }).where(eq(packageOptions.id, option.id));
    }
  }
  await recordActivity(tx, actor, { kind: "day_plan", recordId: row.id, text: `Changed day ${day.value.title}, ${row.place}, ${partLabel(row.part)}` });
  return { ok: true, message: `Day saved: ${day.value.title}.` };
}

async function deleteDay(tx: Transaction, actor: SessionUser, formData: FormData): Promise<ActionResult> {
  const row = await findDay(tx, formData);
  if (!row) return { ok: false, error: "That day was not found." };
  // T-59: a day an option swaps to stays until that option is changed.
  const [swap] = await tx.select({ name: packageOptions.name }).from(packageOptions).where(eq(packageOptions.swapTo, row.id)).orderBy(asc(packageOptions.sortOrder)).limit(1);
  if (swap) return { ok: false, error: `The option ${swap.name} swaps to this day. Change that option first.` };
  await tx.delete(dayPlans).where(eq(dayPlans.id, row.id));
  await recordActivity(tx, actor, { kind: "day_plan", recordId: row.id, text: `Deleted day ${row.title}, ${row.place}, ${partLabel(row.part)}` });
  return { ok: true, message: `Day deleted: ${row.title}.` };
}

// Moves a day one place up or down in its part. The part's days are numbered again from 0, so two
// days never share a place.
async function moveDay(tx: Transaction, actor: SessionUser, formData: FormData): Promise<ActionResult> {
  const row = await findDay(tx, formData);
  if (!row) return { ok: false, error: "That day was not found." };
  const direction = String(formData.get("direction") ?? "");
  if (direction !== "up" && direction !== "down") return { ok: false, error: "Choose up or down." };
  const days = await partDays(tx, row.place, row.part);
  const from = days.findIndex((day) => day.id === row.id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= days.length) return { ok: false, error: direction === "up" ? "That day is already first." : "That day is already last." };
  const order = [...days];
  [order[from], order[to]] = [order[to], order[from]];
  for (const [position, day] of order.entries()) {
    if (day.position !== position) await tx.update(dayPlans).set({ position }).where(eq(dayPlans.id, day.id));
  }
  await recordActivity(tx, actor, {
    kind: "day_plan",
    recordId: row.id,
    text: `Moved day ${row.title} ${direction} to day ${to + 1}, ${row.place}, ${partLabel(row.part)}`,
  });
  return { ok: true, message: `Day moved ${direction}: ${row.title}.` };
}

// T-70 (BR-132): the stops of a day. Each save writes one activity row, kind day_plan, on the day.
// T-76 (BR-143): the entry ticket for each adult and child, in rupees within BR-70. Blank is 0.
function readStop(formData: FormData): Read<{ name: string; hours: number; extra: boolean; ticket: number }> {
  const name = readLine(formData.get("name"), "the stop name", STOP_LIMITS.name);
  if (!name.ok) return name;
  const hours = readHours(formData.get("hours"), "the hours at the stop");
  if (!hours.ok) return hours;
  if (hours.value === null) return { ok: false, error: `Enter the hours at the stop from 0 to ${STOP_LIMITS.maxHours}, in half hours, such as 1.5.` };
  const extra = ["on", "true", "1"].includes(String(formData.get("extra") ?? ""));
  const ticketText = String(formData.get("ticket") ?? "").trim();
  const ticket = ticketText ? readAmount(ticketText) : { ok: true as const, amount: 0 };
  if (!ticket.ok) return { ok: false, error: ticket.error };
  return { ok: true, value: { name: name.value, hours: hours.value, extra, ticket: ticket.amount } };
}

async function stopsOf(reader: typeof db | Transaction, dayId: number) {
  return reader.select().from(dayPlanStops).where(eq(dayPlanStops.dayPlanId, dayId)).orderBy(asc(dayPlanStops.position), asc(dayPlanStops.id));
}

async function findStop(tx: Transaction, formData: FormData) {
  const id = readRecordId(formData.get("id"));
  if (id === null) return null;
  const [stop] = await tx.select().from(dayPlanStops).where(eq(dayPlanStops.id, id)).limit(1);
  if (!stop) return null;
  const [day] = await tx.select().from(dayPlans).where(eq(dayPlans.id, stop.dayPlanId)).limit(1);
  return day ? { stop, day } : null;
}

function stopWhere(day: typeof dayPlans.$inferSelect) {
  return `day ${day.title}, ${day.place}, ${partLabel(day.part)}`;
}

async function addStop(tx: Transaction, actor: SessionUser, formData: FormData): Promise<ActionResult> {
  const dayId = readRecordId(formData.get("dayId"));
  const [day] = dayId === null ? [] : await tx.select().from(dayPlans).where(eq(dayPlans.id, dayId)).limit(1);
  if (!day) return { ok: false, error: "That day was not found." };
  const fields = readStop(formData);
  if (!fields.ok) return fields;
  const current = await stopsOf(tx, day.id);
  if (current.length >= STOP_LIMITS.stops) return { ok: false, error: `A day can have up to ${STOP_LIMITS.stops} stops.` };
  const position = (current.at(-1)?.position ?? -1) + 1;
  await tx.insert(dayPlanStops).values({ dayPlanId: day.id, position, ...fields.value });
  await recordActivity(tx, actor, { kind: "day_plan", recordId: day.id, text: `Added stop ${fields.value.name} to ${stopWhere(day)}` });
  return { ok: true, message: `Stop added: ${fields.value.name}.` };
}

async function updateStop(tx: Transaction, actor: SessionUser, formData: FormData): Promise<ActionResult> {
  const found = await findStop(tx, formData);
  if (!found) return { ok: false, error: "That stop was not found." };
  const fields = readStop(formData);
  if (!fields.ok) return fields;
  await tx.update(dayPlanStops).set(fields.value).where(eq(dayPlanStops.id, found.stop.id));
  await recordActivity(tx, actor, { kind: "day_plan", recordId: found.day.id, text: `Changed stop ${fields.value.name}, ${stopWhere(found.day)}` });
  return { ok: true, message: `Stop saved: ${fields.value.name}.` };
}

async function deleteStop(tx: Transaction, actor: SessionUser, formData: FormData): Promise<ActionResult> {
  const found = await findStop(tx, formData);
  if (!found) return { ok: false, error: "That stop was not found." };
  await tx.delete(dayPlanStops).where(eq(dayPlanStops.id, found.stop.id));
  // The stops left are numbered again from 0, so two never share a place.
  for (const [position, stop] of (await stopsOf(tx, found.day.id)).entries()) {
    if (stop.position !== position) await tx.update(dayPlanStops).set({ position }).where(eq(dayPlanStops.id, stop.id));
  }
  await recordActivity(tx, actor, { kind: "day_plan", recordId: found.day.id, text: `Deleted stop ${found.stop.name}, ${stopWhere(found.day)}` });
  return { ok: true, message: `Stop deleted: ${found.stop.name}.` };
}

async function moveStop(tx: Transaction, actor: SessionUser, formData: FormData): Promise<ActionResult> {
  const found = await findStop(tx, formData);
  if (!found) return { ok: false, error: "That stop was not found." };
  const direction = String(formData.get("direction") ?? "");
  if (direction !== "up" && direction !== "down") return { ok: false, error: "Choose up or down." };
  const stops = await stopsOf(tx, found.day.id);
  const from = stops.findIndex((stop) => stop.id === found.stop.id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= stops.length) return { ok: false, error: direction === "up" ? "That stop is already first." : "That stop is already last." };
  const order = [...stops];
  [order[from], order[to]] = [order[to], order[from]];
  for (const [position, stop] of order.entries()) {
    if (stop.position !== position) await tx.update(dayPlanStops).set({ position }).where(eq(dayPlanStops.id, stop.id));
  }
  await recordActivity(tx, actor, { kind: "day_plan", recordId: found.day.id, text: `Moved stop ${found.stop.name} ${direction} to stop ${to + 1}, ${stopWhere(found.day)}` });
  return { ok: true, message: `Stop moved ${direction}: ${found.stop.name}.` };
}

// BR-111: one line for each place and guest grade. Premier is stored on the rates but never offered
// (BR-18), so it has no line. A blank line removes the stored one.
async function saveHotelNames(tx: Transaction, actor: SessionUser, formData: FormData, places: string[]): Promise<ActionResult> {
  const place = oneLine(formData.get("place"));
  if (!places.includes(place)) return { ok: false, error: "That place was not found." };
  const grade = oneLine(formData.get("grade"));
  if (!(GUEST_GRADES as readonly string[]).includes(grade)) return { ok: false, error: "Choose Deluxe, Executive, Luxury, or Ultra Luxury." };
  const names = readLine(formData.get("names"), "the hotel names", DAY_PLAN_LIMITS.hotelNames, false);
  if (!names.ok) return names;
  const recordId = `${place}: ${grade}`;
  if (!names.value) {
    await tx.delete(placeHotelNames).where(and(eq(placeHotelNames.place, place), eq(placeHotelNames.grade, grade)));
    await recordActivity(tx, actor, { kind: "hotel_names", recordId, text: `Cleared the hotel names for ${place}, ${grade}` });
    return { ok: true, message: `Hotel names cleared: ${place}, ${grade}.` };
  }
  await tx
    .insert(placeHotelNames)
    .values({ place, grade, names: names.value })
    .onConflictDoUpdate({ target: [placeHotelNames.place, placeHotelNames.grade], set: { names: names.value } });
  await recordActivity(tx, actor, { kind: "hotel_names", recordId, text: `Saved the hotel names for ${place}, ${grade}` });
  return { ok: true, message: `Hotel names saved: ${place}, ${grade}.` };
}

// POST /api/office/day-plans. Each save takes the rate-names lock, as a place rename does, so a save
// and a rename at the same moment run one after the other, and two moves never number a part twice.
export async function saveDayPlanAs(actor: SessionUser, formData: FormData): Promise<ActionResult> {
  if (!can(actor, "rates.edit")) return forbidden("You cannot change the day plans.");
  const action = String(formData.get("action") ?? "");
  if (!["add", "update", "delete", "move", "hotel_names", "stop_add", "stop_update", "stop_delete", "stop_move"].includes(action)) return { ok: false, error: "Choose what to save." };
  return db.transaction(async (tx): Promise<ActionResult> => {
    await lockRateNames(tx);
    const places = await ratePlaces(tx);
    if (action === "add") return addDay(tx, actor, formData, places);
    if (action === "update") return updateDay(tx, actor, formData, places);
    if (action === "delete") return deleteDay(tx, actor, formData);
    if (action === "move") return moveDay(tx, actor, formData);
    if (action === "stop_add") return addStop(tx, actor, formData);
    if (action === "stop_update") return updateStop(tx, actor, formData);
    if (action === "stop_delete") return deleteStop(tx, actor, formData);
    if (action === "stop_move") return moveStop(tx, actor, formData);
    return saveHotelNames(tx, actor, formData, places);
  });
}
