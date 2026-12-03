import { deflateRawSync } from "zlib";
import { asc } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  airExtras,
  guideRates,
  hotelRates,
  jeepLines,
  mealRates,
  placeAirFares,
  pricingRules,
  routeKm,
  seasonPlans,
  seasons,
  startCities,
  vehicleFuel,
  vehicleRates,
} from "@/lib/db/schema";
import { can } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session";
import { recordActivity } from "@/lib/office/activity";
import { pakistanToday } from "@/lib/seasons";

// T-79 (BR-149, BR-150, design section 20): the live prices as an Excel file, for reading, not for import.
// One sheet for each table below. Ticket prices stay on the Day plans screen and are not here, and no
// package section (bank details), quote, guest request, or login is read.
type Cell = string | number | null;
export type ExportSheet = { name: string; headers: string[]; rows: Cell[][] };

const yesNo = (value: boolean) => (value ? "Yes" : "No");

// Reads each table once, in a stable order, and maps it to the BR-149 wording.
export async function loadExportSheets(): Promise<ExportSheet[]> {
  const [hotels, vehicles, jeeps, air, cities, rules, meals, margin, plans, fuel, routes, guides, fares] = await Promise.all([
    db.select().from(hotelRates).orderBy(asc(hotelRates.id)),
    db.select().from(vehicleRates).orderBy(asc(vehicleRates.id)),
    db.select().from(jeepLines).orderBy(asc(jeepLines.id)),
    db.select().from(airExtras).orderBy(asc(airExtras.id)),
    db.select().from(startCities).orderBy(asc(startCities.sortOrder), asc(startCities.id)),
    db.select().from(pricingRules).orderBy(asc(pricingRules.id)),
    db.select().from(mealRates).orderBy(asc(mealRates.id)),
    db.select().from(seasons).orderBy(asc(seasons.id)),
    db.select().from(seasonPlans).orderBy(asc(seasonPlans.sortOrder), asc(seasonPlans.id)),
    db.select().from(vehicleFuel).orderBy(asc(vehicleFuel.vehicle)),
    db.select().from(routeKm).orderBy(asc(routeKm.place), asc(routeKm.startCity), asc(routeKm.mode)),
    db.select().from(guideRates).orderBy(asc(guideRates.place)),
    db.select().from(placeAirFares).orderBy(asc(placeAirFares.place)),
  ]);
  return [
    { name: "Hotel rates", headers: ["Place", "Start city", "Grade", "Twin rate", "3-share rate", "Hotel name", "Offered"], rows: hotels.map((r) => [r.place, r.startCity, r.grade, r.twin, r.triple, r.hotelName, yesNo(r.offered)]) },
    { name: "Vehicle rates", headers: ["Place", "Start city", "Mode", "Vehicle", "Rent per day", "Fuel per day", "Toll", "Seats", "On"], rows: vehicles.map((r) => [r.place, r.startCity, r.mode, r.vehicle, r.rent, r.fuel, r.toll, r.seats, yesNo(r.live)]) },
    { name: "Jeep lines", headers: ["Place", "Mode", "Label", "People", "Amount", "On"], rows: jeeps.map((r) => [r.place, r.mode, r.label, r.people, r.amount, yesNo(r.live)]) },
    // BR-149 "air items": the Air extras tab, which is the air_extras table.
    { name: "Air items", headers: ["Islamabad ticket", "Lahore add", "Karachi add", "Welcome pack", "Entry", "Infant extra", "Sticker"], rows: air.map((r) => [r.islamabadTicket, r.lahoreAdd, r.karachiAdd, r.welcomePack, r.entry, r.infantExtra, r.sticker]) },
    { name: "Start cities", headers: ["Start city", "Road trips", "Air trips", "Air extra", "Long route after days", "Long route per vehicle per day"], rows: cities.map((r) => [r.name, yesNo(r.road), yesNo(r.air), r.airExtra, r.longRouteAfterDays, r.longRoutePerVehicleDay]) },
    { name: "Pricing rules", headers: ["Guide per day", "Breakfast per person", "Child fare percent", "Lap infant fare", "Seat infant fare", "People per room", "Comfort hours", "Petrol per liter", "Diesel per liter"], rows: rules.map((r) => [r.guidePerDay, r.breakfastPerPerson, r.childFarePercent, r.lapInfantFare, r.seatInfantFare, r.peoplePerRoom, r.comfortHours, r.petrolPerLiter, r.dieselPerLiter]) },
    { name: "Meal rates", headers: ["Grade", "Dinner", "Lunch"], rows: meals.map((r) => [r.grade, r.dinner, r.lunch]) },
    // BR-149 "the BR-22 margin": the saved profit margin, the seasons table.
    { name: "Profit margin", headers: ["Margin percent"], rows: margin.map((r) => [r.percent]) },
    { name: "Season plans", headers: ["Season", "From month", "From day", "To month", "To day", "Margin percent"], rows: plans.map((r) => [r.name, r.fromMonth, r.fromDay, r.toMonth, r.toDay, r.margin]) },
    { name: "Vehicle fuel", headers: ["Vehicle", "Fuel", "Kilometers per liter"], rows: fuel.map((r) => [r.vehicle, r.fuel, r.kmPerLiter]) },
    { name: "Routes", headers: ["Place", "Start city", "Mode", "Kilometers out and back", "Kilometers per middle day"], rows: routes.map((r) => [r.place, r.startCity, r.mode, r.outAndBack, r.perMiddleDay]) },
    { name: "Guide prices", headers: ["Place", "Guide price per day"], rows: guides.map((r) => [r.place, r.perDay]) },
    { name: "Air fares by place", headers: ["Place", "Adult air fare"], rows: fares.map((r) => [r.place, r.fare]) },
  ];
}

// Characters XML 1.0 cannot hold are dropped, and the rest is escaped.
function xmlText(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function columnName(index: number) {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function sheetXml(sheet: ExportSheet) {
  const rowXml = (cells: Cell[], rowNumber: number) => {
    const parts = cells.flatMap((cell, index) => {
      if (cell === null || cell === "") return [];
      const ref = `${columnName(index)}${rowNumber}`;
      if (typeof cell === "number" && Number.isFinite(cell)) return [`<c r="${ref}"><v>${cell}</v></c>`];
      return [`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlText(String(cell))}</t></is></c>`];
    });
    return `<row r="${rowNumber}">${parts.join("")}</row>`;
  };
  const rows = [rowXml(sheet.headers, 1), ...sheet.rows.map((row, index) => rowXml(row, index + 2))];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.join("")}</sheetData></worksheet>`;
}

// Excel allows 31 characters, and none of [ ] : * ? / \ in a sheet name.
function sheetName(name: string) {
  return name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer) {
  let crc = 0xffffffff;
  for (const byte of data) crc = (CRC_TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// A zip with deflated entries and sizes in each local header, which is what lib/excel-rates.ts reads.
export function zipFiles(files: { name: string; data: Buffer }[]) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const packed = deflateRawSync(file.data);
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x0021, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, packed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x0021, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + packed.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

export function buildWorkbook(sheets: ExportSheet[]) {
  const named = sheets.map((sheet, index) => ({ ...sheet, id: index + 1, label: sheetName(sheet.name) }));
  const xml = (text: string) => Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${text}`, "utf8");
  const contentTypes = xml(
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${named
      .map((s) => `<Override PartName="/xl/worksheets/sheet${s.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join("")}</Types>`,
  );
  const rootRels = xml(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  const workbook = xml(
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${named
      .map((s) => `<sheet name="${xmlText(s.label)}" sheetId="${s.id}" r:id="rId${s.id}"/>`)
      .join("")}</sheets></workbook>`,
  );
  const workbookRels = xml(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${named
      .map((s) => `<Relationship Id="rId${s.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.id}.xml"/>`)
      .join("")}</Relationships>`,
  );
  return zipFiles([
    { name: "[Content_Types].xml", data: contentTypes },
    { name: "_rels/.rels", data: rootRels },
    { name: "xl/workbook.xml", data: workbook },
    { name: "xl/_rels/workbook.xml.rels", data: workbookRels },
    ...named.map((s) => ({ name: `xl/worksheets/sheet${s.id}.xml`, data: Buffer.from(sheetXml(s), "utf8") })),
  ]);
}

// Owner and Manager only (rates permission). Writes one activity row for the download.
export async function exportRatesAs(actor: SessionUser) {
  if (!can(actor, "rates.edit")) return { ok: false as const, error: "You cannot download the prices." };
  const sheets = await loadExportSheets();
  const file = buildWorkbook(sheets);
  const day = pakistanToday();
  await recordActivity(db, actor, { kind: "rates_export", text: `Downloaded the live prices as an Excel file, ${sheets.length} sheets` });
  return { ok: true as const, file, fileName: `twm-live-prices-${day}.xlsx` };
}
