// T-73 (BR-139, BR-140): season plans and the travel date. Nothing here reads the database, so the office
// Quote screen can use it in the browser and the checks can run it alone.

// One season as the quote and the Seasons tab read it. margin is null for no margin of its own.
export type SeasonPlan = {
  id: number;
  name: string;
  fromMonth: number;
  fromDay: number;
  toMonth: number;
  toDay: number;
  margin: number | null;
  sortOrder: number;
};

export const SEASON_NAME_MAX = 40;
// The help text beside a margin box, BR-140.
export const GUEST_MARGIN_HELP = "Guests get the season's margin for their travel date, or the saved margin.";

// BR-139: the four starting seasons, each with no margin of its own. drizzle/0012_phase3.sql adds the same rows,
// and a restore of a backup from before T-73 adds them from here. The April dates are for Moeen to name.
export const STARTING_SEASONS: Omit<SeasonPlan, "id">[] = [
  { name: "Blossom", fromMonth: 4, fromDay: 1, toMonth: 4, toDay: 30, margin: null, sortOrder: 1 },
  { name: "Summer", fromMonth: 5, fromDay: 1, toMonth: 9, toDay: 30, margin: null, sortOrder: 2 },
  { name: "Autumn", fromMonth: 10, fromDay: 10, toMonth: 11, toDay: 30, margin: null, sortOrder: 3 },
  { name: "Winter", fromMonth: 12, fromDay: 1, toMonth: 3, toDay: 30, margin: null, sortOrder: 4 },
];
// BR-140: a travel date is no more than this many years after today.
export const TRAVEL_DATE_YEARS = 3;
// The days of each month in a year that is not a leap year (BR-139).
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// BR-139: a day and a month that exist in a year that is not a leap year. 29 February and 31 April do not.
export function isSeasonDay(month: number, day: number) {
  return Number.isInteger(month) && Number.isInteger(day) && month >= 1 && month <= 12 && day >= 1 && day <= MONTH_DAYS[month - 1];
}

// The place of a day in a year that is not a leap year, 1 to 365.
function dayOfYear(month: number, day: number) {
  return MONTH_DAYS.slice(0, month - 1).reduce((sum, days) => sum + days, 0) + day;
}

// Every day of the year a season holds, across the new year when its first day falls after its last.
function seasonDays(plan: Pick<SeasonPlan, "fromMonth" | "fromDay" | "toMonth" | "toDay">) {
  const first = dayOfYear(plan.fromMonth, plan.fromDay);
  const last = dayOfYear(plan.toMonth, plan.toDay);
  const days = new Set<number>();
  for (let day = first; ; day = day === 365 ? 1 : day + 1) {
    days.add(day);
    if (day === last) break;
  }
  return days;
}

// BR-139: the first season in the list that shares a day with this one, or undefined. A season that
// starts the day after another ends does not overlap it.
export function overlappingSeason(plan: Pick<SeasonPlan, "fromMonth" | "fromDay" | "toMonth" | "toDay">, others: Pick<SeasonPlan, "name" | "fromMonth" | "fromDay" | "toMonth" | "toDay">[]) {
  const mine = seasonDays(plan);
  return others.find((other) => [...seasonDays(other)].some((day) => mine.has(day)));
}

// A travel date, "YYYY-MM-DD", as its year, month, and day. Null when it is not a real date.
export function readDateParts(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const real = new Date(Date.UTC(2000, month - 1, day));
  real.setUTCFullYear(year);
  if (month < 1 || month > 12 || real.getUTCFullYear() !== year || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return null;
  return { year, month, day };
}

// BR-139: the plan whose days hold the date's day and month, across the year end when the first day
// falls after the last. A date outside every plan, no date, or a date that is not real has none. 29 February is
// read as 28 February, because no season has a 29 February.
export function seasonFor<Plan extends Pick<SeasonPlan, "fromMonth" | "fromDay" | "toMonth" | "toDay">>(date: string | null | undefined, plans: Plan[]): Plan | null {
  if (!date) return null;
  const parts = readDateParts(date);
  if (!parts) return null;
  const day = parts.month === 2 && parts.day === 29 ? 28 : parts.day;
  const place = dayOfYear(parts.month, day);
  return plans.find((plan) => seasonDays(plan).has(place)) ?? null;
}

// Today in Pakistan time, as YYYY-MM-DD (BR-140).
export function pakistanToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// The last travel date allowed: the same day and month 3 years on. 29 February falls back to 28 February.
export function lastTravelDate(today: string) {
  const parts = readDateParts(today);
  if (!parts) return today;
  const year = parts.year + TRAVEL_DATE_YEARS;
  const real = new Date(Date.UTC(2000, parts.month - 1, parts.day));
  real.setUTCFullYear(year);
  const day = real.getUTCMonth() === parts.month - 1 ? parts.day : 28;
  return `${String(year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// BR-140: reads a travel date from a form or a request. Blank is no date. A date that does not exist, such as
// 2027-02-30, and one more than 3 years after today are refused. A guest also cannot send a date before today,
// in Pakistan time. The office may use a past date.
export function readTravelDate(
  raw: string,
  audience: "guest" | "office",
  now = new Date(),
): { ok: true; date: string | null } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text) return { ok: true, date: null };
  if (!readDateParts(text)) return { ok: false, error: "Enter the travel date as a real date, such as 2027-10-15." };
  const today = pakistanToday(now);
  if (audience === "guest" && text < today) return { ok: false, error: "Choose a travel date from today on." };
  if (text > lastTravelDate(today)) return { ok: false, error: `Choose a travel date no more than ${TRAVEL_DATE_YEARS} years from today.` };
  return { ok: true, date: text };
}
