import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { seasonPlans } from "@/lib/db/schema";
import { can } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session";
import { forbidden, type ActionResult } from "@/lib/http/result";
import { recordActivity } from "@/lib/office/activity";
import { readRecordId } from "@/lib/office/record-id";
import { readMarginPercent } from "@/lib/quote";
import { isSeasonDay, MONTH_NAMES, overlappingSeason, SEASON_NAME_MAX } from "@/lib/seasons";

// T-73 (BR-139, BR-150): the Seasons tab. Owner and Manager only, which is the rates permission. A save
// takes this lock first and checks the name and the overlap inside its transaction, so two saves at the same
// moment run one after the other, and the second sees the first.
const SEASONS_LOCK = 7301;

type SeasonValues = {
  name: string;
  fromMonth: number;
  fromDay: number;
  toMonth: number;
  toDay: number;
  margin: number | null;
};

// A whole number typed in a form field.
function readWhole(value: FormDataEntryValue | null, label: string): { ok: true; value: number } | { ok: false; error: string } {
  const text = String(value ?? "").trim();
  if (!/^\d{1,2}$/.test(text)) return { ok: false, error: `Enter ${label} as a whole number.` };
  return { ok: true, value: Number(text) };
}

function dayText(month: number, day: number) {
  return `${day} ${MONTH_NAMES[month - 1]}`;
}

// The season's fields from the form: a name of 1 to 40 characters, two days that exist in a year that is
// not a leap year, and a margin from 0 to 100, or blank for none.
function readSeasonValues(formData: FormData): { ok: true; values: SeasonValues } | { ok: false; error: string } {
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Enter the season's name." };
  if (name.length > SEASON_NAME_MAX) return { ok: false, error: `Enter a name of ${SEASON_NAME_MAX} characters or less.` };
  const fromMonth = readWhole(formData.get("fromMonth"), "the first month");
  if (!fromMonth.ok) return fromMonth;
  const fromDay = readWhole(formData.get("fromDay"), "the first day");
  if (!fromDay.ok) return fromDay;
  const toMonth = readWhole(formData.get("toMonth"), "the last month");
  if (!toMonth.ok) return toMonth;
  const toDay = readWhole(formData.get("toDay"), "the last day");
  if (!toDay.ok) return toDay;
  if (!isSeasonDay(fromMonth.value, fromDay.value)) {
    return { ok: false, error: `The first day, ${fromDay.value} of month ${fromMonth.value}, does not exist in a year that is not a leap year.` };
  }
  if (!isSeasonDay(toMonth.value, toDay.value)) {
    return { ok: false, error: `The last day, ${toDay.value} of month ${toMonth.value}, does not exist in a year that is not a leap year.` };
  }
  const marginText = String(formData.get("margin") ?? "").trim();
  let margin: number | null = null;
  if (marginText) {
    const read = readMarginPercent(marginText);
    if (!read.ok) return read;
    margin = read.percent;
  }
  return { ok: true, values: { name, fromMonth: fromMonth.value, fromDay: fromDay.value, toMonth: toMonth.value, toDay: toDay.value, margin } };
}

function describe(values: SeasonValues) {
  const days = `${dayText(values.fromMonth, values.fromDay)} to ${dayText(values.toMonth, values.toDay)}`;
  return `${values.name}, ${days}, ${values.margin === null ? "no margin of its own" : `margin ${values.margin} percent`}`;
}

// Adds a season, or saves one (id), after the name and overlap checks. All of it runs in one transaction.
async function writeSeason(actor: SessionUser, formData: FormData, adding: boolean): Promise<ActionResult> {
  if (!can(actor, "rates.edit")) return forbidden("You cannot change a season.");
  const id = adding ? null : readRecordId(formData.get("id"));
  if (!adding && id === null) return { ok: false, error: "That season was not found." };
  const read = readSeasonValues(formData);
  if (!read.ok) return read;
  const values = read.values;
  return db.transaction(async (tx): Promise<ActionResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(${SEASONS_LOCK})`);
    const all = await tx.select().from(seasonPlans);
    if (id !== null && !all.some((row) => row.id === id)) return { ok: false, error: "That season was not found." };
    const others = all.filter((row) => row.id !== id);
    if (others.some((row) => row.name.toLowerCase() === values.name.toLowerCase())) {
      return { ok: false, error: `There is already a season named ${values.name}.` };
    }
    const clash = overlappingSeason(values, others);
    if (clash) {
      return { ok: false, error: `${values.name} overlaps ${clash.name}, ${dayText(clash.fromMonth, clash.fromDay)} to ${dayText(clash.toMonth, clash.toDay)}. Change the dates so no day is in two seasons.` };
    }
    if (id === null) {
      const next = all.reduce((top, row) => Math.max(top, row.sortOrder), 0) + 1;
      const [added] = await tx.insert(seasonPlans).values({ ...values, sortOrder: next }).returning({ id: seasonPlans.id });
      await recordActivity(tx, actor, { kind: "season_plan", recordId: added.id, text: `Added season ${describe(values)}` });
      return { ok: true, message: "Season added." };
    }
    await tx.update(seasonPlans).set(values).where(eq(seasonPlans.id, id));
    await recordActivity(tx, actor, { kind: "season_plan", recordId: id, text: `Saved season ${describe(values)}` });
    return { ok: true, message: "Season saved." };
  });
}

export function saveSeasonPlanAs(actor: SessionUser, formData: FormData) {
  return writeSeason(actor, formData, false);
}

export function addSeasonPlanAs(actor: SessionUser, formData: FormData) {
  return writeSeason(actor, formData, true);
}

// BR-150: deleting a season is an edit, open to the same roles. A quote that was saved in it keeps its season's name.
export async function deleteSeasonPlanAs(actor: SessionUser, formData: FormData): Promise<ActionResult> {
  if (!can(actor, "rates.edit")) return forbidden("You cannot change a season.");
  const id = readRecordId(formData.get("id"));
  if (id === null) return { ok: false, error: "That season was not found." };
  return db.transaction(async (tx): Promise<ActionResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(${SEASONS_LOCK})`);
    const [row] = await tx.delete(seasonPlans).where(eq(seasonPlans.id, id)).returning({ name: seasonPlans.name });
    if (!row) return { ok: false, error: "That season was not found." };
    await recordActivity(tx, actor, { kind: "season_plan", recordId: id, text: `Deleted season ${row.name}` });
    return { ok: true, message: "Season deleted." };
  });
}
