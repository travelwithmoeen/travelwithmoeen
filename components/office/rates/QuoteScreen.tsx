"use client";

import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { SaveBar } from "@/components/office/content/SaveBar";
import { Alert } from "@/components/office/ui/Alert";
import { Badge } from "@/components/office/ui/Badge";
import { Button } from "@/components/office/ui/Button";
import { Card } from "@/components/office/ui/Card";
import { Field, helpId } from "@/components/office/ui/Field";
import { SegmentedControl } from "@/components/office/ui/SegmentedControl";
import { Table } from "@/components/office/ui/Table";
import { apiPath } from "@/lib/http/api-path";
import { postOfficeForm } from "@/lib/http/office-client";
import type { ActionResult } from "@/lib/http/result";
import { GUEST_MARGIN_HELP, seasonFor, type SeasonPlan } from "@/lib/seasons";
import { GUEST_GRADES, HOTEL_CHOICE_LABELS, HOTEL_CHOICES, MARGIN_MAX, type HotelChoice, type QuoteOptions, type TripMode } from "@/lib/quote";

// T-37h (BR-46, BR-84): one night of Change per night. pick is blank for the starting rate, a guest
// grade, or "typed" for a rate typed in rate. hotel is the hotel name for a changed night.
type NightRow = { pick: string; rate: string; hotel: string };
const TYPED = "typed";
// The most nights a trip has: 60 days.
const MAX_NIGHTS = 59;

// The fields of one quote. Their names are the fields POST /api/office/rates reads for kind=quote.
type QuoteFields = {
  // T-37h: With hotel, No hotel, or Hotel only, and under With hotel, Same hotel all nights or Change
  // per night. Hotel only sends its nights, not its days.
  hotelChoice: HotelChoice;
  nightPlan: "same" | "each";
  nights: string;
  nightRows: NightRow[];
  place: string;
  mode: string;
  startCity: string;
  grade: string;
  vehicle: string;
  days: string;
  adults: string;
  children: string;
  lapInfants: string;
  seatInfants: string;
  seasonPercent: string;
  // T-73 (BR-140): the travel date, YYYY-MM-DD, or blank.
  travelDate: string;
  guide: boolean;
  // Dinner each night. The field keeps the name meals, which the server reads.
  meals: boolean;
  lunch: boolean;
  // BR-89: the air tickets, on unless staff turn them off.
  tickets: boolean;
  // BR-92: a count staff typed, or null for the automatic count.
  roomCount: string | null;
  vehicleCount: string | null;
  day: string;
  dayChange: string;
  dayVehicle: string;
  dayRent: string;
  dayFuel: string;
  extraName: string;
  extraAmount: string;
  otherNote: string;
  otherRent: string;
  otherFuel: string;
  otherToll: string;
  otherSeats: string;
};

type QuoteResult = {
  ok: true;
  hotelChoice: HotelChoice;
  // BR-50: one total for each hotel choice, or the reason it cannot be priced.
  totals?: Record<HotelChoice, { total: number } | { error: string }>;
  subtotal: number;
  profit: number;
  total: number;
  seasonPercent: number;
  // T-73: the season of the travel date, or null.
  seasonName: string | null;
  lines: { label: string; amount: number; working: string }[];
  nights: { night: number; rate: number; hotelName: string }[];
  days: { day: number; vehicle: string; rent: number; fuel: number; toll: number; cleared: boolean }[];
  averageNightly: number;
  averageGrade: string;
  nearestGrade: boolean;
  hotelName: string;
  vehicleName: string;
  autoRooms: number;
  autoVehicleCount: number;
};

// The rates the Stay and services switches show beside each choice (BR-94).
export type QuoteRates = {
  guidePerDay: number | null;
  guideByPlace: Record<string, number>;
  meals: { grade: string; dinner: number; lunch: number }[];
  islamabadTicket: number | null;
  // T-72 (BR-137): the places with their own adult air fare, used in place of the Islamabad ticket.
  airFareByPlace: Record<string, number>;
  airExtras: Record<string, number>;
};

type Priced = { result: QuoteResult } | { error: string } | null;

const OTHER = "Other";

function rupees(amount: number) {
  return `Rs ${Math.round(amount).toLocaleString("en-US")}`;
}

function isWhole(value: string) {
  return /^\d+$/.test(value.trim());
}

// The nights of the quote as it stands: the days minus one, or the typed nights on Hotel only.
function nightCount(fields: QuoteFields) {
  if (fields.hotelChoice === "none") return 0;
  const count = fields.hotelChoice === "only" ? Number(fields.nights) : Number(fields.days) - 1;
  return isWhole(fields.hotelChoice === "only" ? fields.nights : fields.days) ? Math.min(Math.max(count, 0), MAX_NIGHTS) : 0;
}

// T-37h (BR-46, BR-84): the changed nights of Change per night, With hotel only. A night left on the
// starting rate is not sent.
function nightEdits(fields: QuoteFields) {
  if (fields.hotelChoice !== "with" || fields.nightPlan !== "each") return [];
  const edits: { night: number; grade: string; rate: string; hotelName: string }[] = [];
  for (let night = 1; night <= nightCount(fields); night += 1) {
    const row = fields.nightRows[night - 1];
    if (!row?.pick) continue;
    edits.push({ night, grade: row.pick === TYPED ? "" : row.pick, rate: row.pick === TYPED ? row.rate : "", hotelName: row.hotel });
  }
  return edits;
}

// The same quote as JSON for POST /api/quote, which prices it for an Owner or a Manager with the
// lines and the profit. The edits go as lists; this screen has one day edit.
function quoteRequest(fields: QuoteFields) {
  const body: Record<string, unknown> = {
    hotelChoice: fields.hotelChoice,
    nights: fields.nights,
    place: fields.place,
    startCity: fields.startCity,
    mode: fields.mode,
    days: fields.days,
    adults: fields.adults,
    children: fields.children || "0",
    lapInfants: fields.lapInfants || "0",
    seatInfants: fields.seatInfants || "0",
    grade: fields.grade,
    vehicle: fields.vehicle,
    guide: fields.guide,
    meals: fields.meals,
    lunch: fields.lunch,
    tickets: fields.tickets,
    seasonPercent: fields.seasonPercent,
    otherNote: fields.otherNote,
  };
  if (fields.travelDate) body.travelDate = fields.travelDate;
  if (fields.roomCount?.trim()) body.roomCount = fields.roomCount;
  if (fields.vehicleCount?.trim()) body.vehicleCount = fields.vehicleCount;
  if (fields.vehicle === OTHER) {
    Object.assign(body, { otherRent: fields.otherRent, otherFuel: fields.otherFuel, otherToll: fields.otherToll, otherSeats: fields.otherSeats });
  }
  const edits = nightEdits(fields);
  if (edits.length > 0) body.nightEdits = edits;
  if (fields.dayChange === "clear") body.dayEdits = [{ day: fields.day, cleared: true }];
  if (fields.dayChange === "jeep") body.dayEdits = [{ day: fields.day, jeep: true, rent: fields.dayRent, fuel: fields.dayFuel }];
  if (fields.dayChange === "vehicle") body.dayEdits = [{ day: fields.day, vehicle: fields.dayVehicle }];
  if (fields.extraName.trim() || fields.extraAmount.trim()) {
    body.paidExtras = [{ name: fields.extraName, amount: fields.extraAmount }];
  }
  return body;
}

type QuoteScreenProps = {
  // The start cities for each travel mode, and the places offered from each (BR-90, BR-91).
  options: QuoteOptions;
  vehicles: string[];
  margin: number;
  // T-73 (BR-139): the season plans, for the margin a travel date starts at.
  seasonPlans: SeasonPlan[];
  rates: QuoteRates;
};

function tripMode(mode: string): TripMode {
  return mode === "air" ? "air" : "road";
}

// After the travel mode or the start city changes, the start city and the place stay among the ones
// offered: Islamabad and Skardu Valley when they are offered, otherwise the first of each list. Hotel
// only offers its own places, and keeps the start city for when the choice changes back.
function offered(fields: QuoteFields, options: QuoteOptions): QuoteFields {
  if (fields.hotelChoice === "only") {
    const list = options.hotelOnly;
    const place = list.includes(fields.place) ? fields.place : list.includes("Skardu Valley") ? "Skardu Valley" : list[0] ?? "";
    return place === fields.place ? fields : { ...fields, place };
  }
  const cities = options.startCities[tripMode(fields.mode)];
  const startCity = cities.includes(fields.startCity) ? fields.startCity : cities.includes("Islamabad") ? "Islamabad" : cities[0] ?? "";
  const places = options.places[tripMode(fields.mode)][startCity] ?? [];
  const place = places.includes(fields.place) ? fields.place : places.includes("Skardu Valley") ? "Skardu Valley" : places[0] ?? "";
  return startCity === fields.startCity && place === fields.place ? fields : { ...fields, startCity, place };
}

// The Quote tab, laid out like the costing desk (BR-94): Route, Party, Stay and services, then the
// changes, with the price and each line's working beside the form, or above it on a phone.
export function QuoteScreen({ options, vehicles, margin, seasonPlans, rates }: QuoteScreenProps) {
  const [fields, setFields] = useState<QuoteFields>(() => offered({
    hotelChoice: "with",
    nightPlan: "same",
    nights: "4",
    nightRows: [],
    place: "Skardu Valley",
    mode: "road",
    startCity: "Islamabad",
    grade: "Deluxe",
    vehicle: vehicles.includes("Gli Car") ? "Gli Car" : vehicles[0] ?? OTHER,
    days: "5",
    adults: "2",
    children: "0",
    lapInfants: "0",
    seatInfants: "0",
    seasonPercent: String(margin),
    travelDate: "",
    guide: false,
    meals: false,
    lunch: false,
    tickets: true,
    roomCount: null,
    vehicleCount: null,
    day: "",
    dayChange: "",
    dayVehicle: "",
    dayRent: "",
    dayFuel: "",
    extraName: "",
    extraAmount: "",
    otherNote: "",
    otherRent: "",
    otherFuel: "",
    otherToll: "",
    otherSeats: "",
  }, options));
  const [priced, setPriced] = useState<Priced>(null);
  const [pricing, setPricing] = useState(false);
  const [saved, setSaved] = useState<ActionResult | null>(null);
  const [saving, startSaving] = useTransition();
  const requestCount = useRef(0);

  const set = <K extends keyof QuoteFields>(name: K, value: QuoteFields[K]) => {
    setSaved(null);
    setFields((current) => offered({ ...current, [name]: value }, options));
  };

  // Price the quote a moment after the last change. Only the newest answer is shown.
  useEffect(() => {
    const request = ++requestCount.current;
    const timer = window.setTimeout(async () => {
      setPricing(true);
      try {
        const response = await fetch(apiPath("/api/quote"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify(quoteRequest(fields)),
        });
        const body = (await response.json()) as QuoteResult | { ok: false; error: string };
        if (request !== requestCount.current) return;
        setPriced(body.ok ? { result: body } : { error: body.error });
      } catch {
        if (request === requestCount.current) setPriced({ error: "The quote could not be priced. Check the connection." });
      } finally {
        if (request === requestCount.current) setPricing(false);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [fields]);

  // T-73 (BR-140): choosing or changing the travel date sets the margin field to the season's margin, or to the
  // saved margin when the date has no season or the season has no margin of its own. Staff can then change it.
  const chooseDate = (travelDate: string) => {
    setSaved(null);
    setFields((current) => ({ ...current, travelDate, seasonPercent: String(seasonFor(travelDate, seasonPlans)?.margin ?? margin) }));
  };

  // T-37h: the days and the nights follow each other when the choice changes, so a 5-day quote is 4
  // nights on Hotel only. Going back to Same hotel all nights drops the night changes.
  const chooseHotel = (choice: HotelChoice) => {
    setSaved(null);
    setFields((current) => {
      const next = { ...current, hotelChoice: choice };
      if (choice === "only" && current.hotelChoice !== "only" && isWhole(current.days)) next.nights = String(Math.max(Number(current.days) - 1, 1));
      if (choice !== "only" && current.hotelChoice === "only" && isWhole(current.nights)) next.days = String(Number(current.nights) + 1);
      return offered(next, options);
    });
  };
  const choosePlan = (plan: "same" | "each") => {
    setSaved(null);
    setFields((current) => ({ ...current, nightPlan: plan, nightRows: plan === "same" ? [] : current.nightRows }));
  };
  const setNight = (night: number, change: Partial<NightRow>) => {
    setSaved(null);
    setFields((current) => {
      const nightRows = [...current.nightRows];
      for (let index = nightRows.length; index < night; index += 1) nightRows[index] = { pick: "", rate: "", hotel: "" };
      nightRows[night - 1] = { ...nightRows[night - 1], ...change };
      return { ...current, nightRows };
    });
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData();
    form.set("kind", "quote");
    for (const [name, value] of Object.entries(fields)) {
      if (value === null || Array.isArray(value) || name === "nightPlan") continue;
      if (typeof value === "boolean") {
        // The tickets are on unless the form says off, so off is sent too.
        if (value) form.set(name, "on");
        else if (name === "tickets") form.set(name, "off");
      } else {
        form.set(name, value);
      }
    }
    // Each changed night, as four lists in the same order.
    for (const edit of nightEdits(fields)) {
      form.append("nightNumber", String(edit.night));
      form.append("nightGrade", edit.grade);
      form.append("nightRate", edit.rate);
      form.append("nightHotel", edit.hotelName);
    }
    startSaving(async () => setSaved(await postOfficeForm("/api/office/rates", form, "Saving quote")));
  };

  const result = priced && "result" in priced ? priced.result : null;
  const startCities = options.startCities[tripMode(fields.mode)];
  const places = options.places[tripMode(fields.mode)][fields.startCity] ?? [];
  const editedNights = new Set(nightEdits(fields).map((edit) => edit.night));
  const choice = fields.hotelChoice;
  const transport = choice !== "only";
  const hotel = choice !== "none";
  const nightsShown = nightCount(fields);
  const editedDay = fields.dayChange ? Number(fields.day) : 0;
  const marginSlider = isWhole(fields.seasonPercent) ? Math.min(Number(fields.seasonPercent), MARGIN_MAX) : margin;
  const text = (name: keyof QuoteFields, label: string, extra: { numeric?: boolean; optional?: boolean; help?: string } = {}) => (
    <Field id={`quote-${name}`} label={label} optional={extra.optional} help={extra.help}>
      <input
        className="input"
        id={`quote-${name}`}
        name={name}
        inputMode={extra.numeric ? "numeric" : undefined}
        autoComplete="off"
        value={String(fields[name])}
        aria-describedby={extra.help ? helpId(`quote-${name}`) : undefined}
        onChange={(event) => set(name, event.target.value)}
      />
    </Field>
  );
  const choose = (name: keyof QuoteFields, label: string, options: [string, string][], help?: string) => (
    <Field id={`quote-${name}`} label={label} help={help}>
      <select
        className="select"
        id={`quote-${name}`}
        name={name}
        value={String(fields[name])}
        aria-describedby={help ? helpId(`quote-${name}`) : undefined}
        onChange={(event) => set(name, event.target.value)}
      >
        {options.map(([value, optionLabel]) => (
          <option key={value} value={value}>
            {optionLabel}
          </option>
        ))}
      </select>
    </Field>
  );

  const air = transport && fields.mode === "air";
  const mealRate = rates.meals.find((row) => row.grade === fields.grade);
  // T-72: a place with its own air fare uses it in place of the Islamabad ticket, with the start city extra on top.
  const baseFare = rates.airFareByPlace[fields.place] ?? rates.islamabadTicket;
  const adultFare = baseFare === null ? null : baseFare + (rates.airExtras[fields.startCity] ?? 0);
  const typed = fields.roomCount !== null || fields.vehicleCount !== null;
  // A count field shows the typed number, or the automatic one from the last price.
  const count = (name: "roomCount" | "vehicleCount", label: string, auto: number | undefined) => {
    const value = fields[name];
    return (
      <div className="field">
        <label className="label" htmlFor={`quote-${name}`}>
          {label} {value === null ? <Badge>Auto</Badge> : <Badge tone="accent">Typed</Badge>}
        </label>
        <input
          className="input"
          id={`quote-${name}`}
          name={name}
          inputMode="numeric"
          autoComplete="off"
          value={value ?? (auto === undefined ? "" : String(auto))}
          // On Auto the box shows the automatic count selected, so the first key replaces it: typing 3
          // gives 3, not 13. A click or a tap would put the caret back, so on Auto it selects again.
          onFocus={(event) => {
            if (value === null) event.currentTarget.select();
          }}
          onMouseUp={(event) => {
            if (value !== null) return;
            event.preventDefault();
            event.currentTarget.select();
          }}
          onChange={(event) => {
            const typed = event.target.value;
            if (typed.trim()) {
              set(name, typed);
              return;
            }
            // An emptied box goes back to Auto, and its automatic count is selected again, so the
            // next key replaces it.
            const input = event.currentTarget;
            set(name, null);
            window.requestAnimationFrame(() => {
              if (document.activeElement === input) input.select();
            });
          }}
        />
      </div>
    );
  };
  const service = (name: "tickets" | "guide" | "meals" | "lunch", label: string, rate: string) => (
    <label className="switch quote-service">
      <input type="checkbox" role="switch" name={name} checked={fields[name]} onChange={(event) => set(name, event.target.checked)} />
      <span className="track" aria-hidden="true">
        <span className="thumb" />
      </span>
      <span>
        {label}{" "}
        <small className="help quote-rate">{rate}</small>
      </span>
    </label>
  );

  return (
    <form onSubmit={submit} className="stack" aria-busy={saving || undefined}>
      <fieldset className="form-lock" disabled={saving}>
      <div className="quote-form">
        <div className="quote-side">
          <Card title="Hotel" description="With hotel has a hotel and the trip. No hotel keeps the trip without the hotel. Hotel only is the hotel nights alone.">
            <div className="stack">
              <SegmentedControl
                name="hotelChoice"
                legend="Hotel choice"
                options={HOTEL_CHOICES.map((value) => ({ value, label: HOTEL_CHOICE_LABELS[value] }))}
                value={choice}
                onChange={(value) => chooseHotel(value as HotelChoice)}
              />
              {choice === "with" ? (
                <SegmentedControl
                  name="nightPlan"
                  legend="Nights"
                  options={[
                    { value: "same", label: "Same hotel all nights" },
                    { value: "each", label: "Change per night" },
                  ]}
                  value={fields.nightPlan}
                  onChange={(value) => choosePlan(value === "each" ? "each" : "same")}
                />
              ) : null}
            </div>
          </Card>

          {transport ? (
            <Card title="Route" description="Where the trip goes, how it travels, and for how long.">
              <div className="form-grid">
                {choose("mode", "Travel by", [["road", "Road"], ["air", "Air"]])}
                {choose(
                  "startCity",
                  "Start city",
                  startCities.length ? startCities.map((city) => [city, city]) : [["", "No start city for this travel mode"]],
                  "Only the start cities for this travel mode are offered.",
                )}
                {choose(
                  "place",
                  "Place",
                  places.length ? places.map((place) => [place, place]) : [["", "No place is offered from this start city"]],
                  "A place is offered when it has a hotel rate and a vehicle rate for this trip.",
                )}
                {text("days", "Days", { numeric: true })}
              </div>
            </Card>
          ) : (
            <Card title="Stay" description="The city and the number of nights. Hotel only has no transport.">
              <div className="form-grid">
                {choose(
                  "place",
                  "City",
                  options.hotelOnly.length ? options.hotelOnly.map((place) => [place, place]) : [["", "No place has a hotel rate"]],
                  "A place is offered when it has an Islamabad road or an Air hotel rate.",
                )}
                {text("nights", "Nights", { numeric: true, help: `1 to ${MAX_NIGHTS}.` })}
              </div>
            </Card>
          )}

          <Card
            title="Party"
            description={
              !hotel
                ? "The travelers and the vehicles. The vehicles are worked out for you, and you can type a different count."
                : !transport
                  ? "The travelers and the rooms. The rooms are worked out for you, and you can type a different count."
                  : "The travelers, the rooms, and the vehicles. Rooms and vehicles are worked out for you, and you can type a different count."
            }
          >
            <div className="form-grid">
              {text("adults", "Adults", { numeric: true })}
              {text("children", "Children", { numeric: true })}
              {text("lapInfants", "Lap infants", { numeric: true })}
              {text("seatInfants", "Infants with a seat", { numeric: true })}
              {hotel ? count("roomCount", "Rooms", result?.autoRooms) : null}
              {transport ? choose("vehicle", "Vehicle", [...vehicles.map((name): [string, string] => [name, name]), [OTHER, "Other, typed below"]]) : null}
              {transport ? count("vehicleCount", "Vehicles", result?.autoVehicleCount) : null}
              <div className="field quote-auto">
                <Button
                  variant="ghost"
                  icon="refresh"
                  disabled={!typed}
                  onClick={() => {
                    setSaved(null);
                    setFields((current) => ({ ...current, roomCount: null, vehicleCount: null }));
                  }}
                >
                  Back to auto counts
                </Button>
              </div>
            </div>
          </Card>

          <Card title={hotel ? "Stay and services" : "Services"} description={hotel ? "The hotel grade and what the quote includes, each with its rate." : "What the quote includes, each with its rate. No hotel has no meals."}>
            <div className="form-grid">
              {hotel ? choose("grade", "Hotel grade", GUEST_GRADES.map((grade) => [grade, grade])) : null}
              <Field
                id="quote-travelDate"
                label="Travel date"
                optional
                help={result?.seasonName ? `Season: ${result.seasonName}.` : "Choosing a date sets the profit margin to its season's margin. A date in no season uses the saved margin."}
              >
                <input
                  className="input"
                  id="quote-travelDate"
                  name="travelDate"
                  type="date"
                  autoComplete="off"
                  value={fields.travelDate}
                  aria-describedby={helpId("quote-travelDate")}
                  onChange={(event) => chooseDate(event.target.value)}
                />
              </Field>
              <div className="field full quote-services">
                {air ? service("tickets", "Air tickets", adultFare === null ? "" : `${rupees(adultFare)} an adult`) : null}
                {transport ? service("guide", "Tour guide", (rates.guideByPlace[fields.place] ?? rates.guidePerDay) === null ? "" : `${rupees(rates.guideByPlace[fields.place] ?? rates.guidePerDay ?? 0)} a day`) : null}
                {hotel ? service("meals", "Dinner", mealRate ? `${rupees(mealRate.dinner)} a person a night` : "No rate for this grade") : null}
                {hotel ? service("lunch", "Lunch", mealRate ? `${rupees(mealRate.lunch)} a person a day` : "No rate for this grade") : null}
              </div>
              <div className="field">
                <label className="label" htmlFor="quote-seasonPercent">
                  Profit margin for this quote, percent
                </label>
                <input
                  className="input"
                  id="quote-seasonPercent"
                  name="seasonPercent"
                  inputMode="numeric"
                  autoComplete="off"
                  value={fields.seasonPercent}
                  aria-describedby={helpId("quote-seasonPercent")}
                  onChange={(event) => set("seasonPercent", event.target.value)}
                />
                <p className="help" id={helpId("quote-seasonPercent")}>
                  Starts at the saved margin, {margin} percent, or at the margin of the travel date&apos;s season. {GUEST_MARGIN_HELP}
                </p>
              </div>
              <div className="field">
                <label className="label" htmlFor="quote-margin-slider">
                  Profit margin slider
                </label>
                <input
                  className="range"
                  id="quote-margin-slider"
                  type="range"
                  min={0}
                  max={MARGIN_MAX}
                  step={1}
                  value={marginSlider}
                  aria-valuetext={`${marginSlider} percent`}
                  onChange={(event) => set("seasonPercent", event.target.value)}
                />
              </div>
            </div>
          </Card>

          {choice === "with" && fields.nightPlan === "each" ? (
            <Card title="Change per night" description={`Each night starts at the quote's ${fields.grade} rate, shown as Starting rate. Pick another grade for a night, or type its rate, and name its hotel.`}>
              {nightsShown > 0 ? (
                <Table label="Nights to change">
                  <thead>
                    <tr>
                      <th scope="col">Night</th>
                      <th scope="col">Rate from</th>
                      <th scope="col">Rate</th>
                      <th scope="col">Hotel</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...Array(nightsShown).keys()].map((index) => index + 1).map((night) => {
                      const row = fields.nightRows[night - 1] ?? { pick: "", rate: "", hotel: "" };
                      const line = result?.nights.find((item) => item.night === night);
                      return (
                        <tr key={night} className={row.pick ? "is-edited" : undefined}>
                          <td>
                            <b>Night {night}</b>
                          </td>
                          <td data-label="Rate from">
                            <select
                              className="select"
                              aria-label={`Rate from, night ${night}`}
                              value={row.pick}
                              onChange={(event) => setNight(night, { pick: event.target.value })}
                            >
                              <option value="">Starting rate</option>
                              {GUEST_GRADES.map((grade) => (
                                <option key={grade} value={grade}>
                                  {grade}
                                </option>
                              ))}
                              <option value={TYPED}>Type a rate</option>
                            </select>
                          </td>
                          <td data-label="Rate">
                            {row.pick === TYPED ? (
                              <input
                                className="input"
                                inputMode="numeric"
                                autoComplete="off"
                                aria-label={`Rate for night ${night}`}
                                value={row.rate}
                                onChange={(event) => setNight(night, { rate: event.target.value })}
                              />
                            ) : line ? (
                              rupees(line.rate)
                            ) : (
                              <span className="muted">Not priced yet</span>
                            )}
                          </td>
                          <td data-label="Hotel">
                            {row.pick ? (
                              <input
                                className="input"
                                autoComplete="off"
                                aria-label={`Hotel for night ${night}`}
                                placeholder={line?.hotelName || "Hotel name"}
                                value={row.hotel}
                                onChange={(event) => setNight(night, { hotel: event.target.value })}
                              />
                            ) : (
                              line?.hotelName || <span className="muted">No name</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              ) : (
                <p className="help">A one-day trip has no hotel night.</p>
              )}
            </Card>
          ) : null}

          {transport ? (
            <Card title="Changes and extras" description="One day, a paid extra, and a vehicle mix the rate tables do not have.">
              <div className="stack">
                {fields.vehicle === OTHER ? (
                  <section className="quote-part" aria-labelledby="quote-other-head">
                    <h4 id="quote-other-head">Other vehicle</h4>
                    <p className="help">Every amount is checked by the server.</p>
                    <div className="form-grid">
                      <div className="field full">
                        <label className="label" htmlFor="quote-otherNote">
                          The mix
                        </label>
                        <input className="input" id="quote-otherNote" name="otherNote" value={fields.otherNote} placeholder="For example, a Prado and a Gli car" onChange={(event) => set("otherNote", event.target.value)} />
                      </div>
                      {text("otherRent", "Rent per day", { numeric: true })}
                      {text("otherFuel", "Fuel per day", { numeric: true })}
                      {text("otherToll", "Toll", { numeric: true })}
                      {text("otherSeats", "Seats", { numeric: true })}
                    </div>
                  </section>
                ) : null}
                <section className="quote-part" aria-labelledby="quote-day-head">
                  <h4 id="quote-day-head">Change one day</h4>
                  <p className="help">No vehicle, a jeep, or a higher vehicle on one day.</p>
                  <div className="form-grid">
                    {choose("dayChange", "That day", [["", "Keep the vehicle"], ["clear", "No vehicle"], ["jeep", "Jeep"], ["vehicle", "Higher vehicle"]])}
                    {text("day", "Day number", { numeric: true, optional: !fields.dayChange })}
                    {fields.dayChange === "vehicle" ? choose("dayVehicle", "Higher vehicle", [["", "Choose a vehicle"], ...vehicles.map((name): [string, string] => [name, name])]) : null}
                    {fields.dayChange === "jeep" ? text("dayRent", "Jeep rent", { numeric: true }) : null}
                    {fields.dayChange === "jeep" ? text("dayFuel", "Jeep fuel", { numeric: true }) : null}
                  </div>
                </section>
                <section className="quote-part" aria-labelledby="quote-extra-head">
                  <h4 id="quote-extra-head">Paid extra</h4>
                  <p className="help">One added cost, such as a permit or an entry ticket.</p>
                  <div className="form-grid">
                    {text("extraName", "What it is", { optional: true })}
                    {text("extraAmount", "Amount", { numeric: true, optional: true })}
                  </div>
                </section>
              </div>
            </Card>
          ) : null}
          {result ? (
            <Card
              title={!hotel ? "Days" : !transport ? "Nights" : "Nights and days"}
              description={!hotel ? "Each day's vehicle. The edited day is marked." : !transport ? "Each night's hotel rate." : "Each night's hotel rate and each day's vehicle. The changed night or day is marked."}
            >
              <div className="form-grid">
                {hotel ? (
                  <Table label="Nights" flat>
                    <thead>
                      <tr>
                        <th scope="col">Night</th>
                        <th scope="col" className="r">
                          Rate
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.nights.map((row) => (
                        <tr key={row.night} className={editedNights.has(row.night) ? "is-edited" : undefined}>
                          <td>Night {row.night}</td>
                          <td className="r">{rupees(row.rate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                ) : null}
                {transport ? (
                  <Table label="Days" flat>
                    <thead>
                      <tr>
                        <th scope="col">Day</th>
                        <th scope="col">Vehicle</th>
                        <th scope="col" className="r">
                          Rent
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.days.map((row) => (
                        <tr key={row.day} className={row.day === editedDay ? "is-edited" : undefined}>
                          <td>Day {row.day}</td>
                          <td>{row.cleared ? "No vehicle" : row.vehicle}</td>
                          <td className="r">{rupees(row.rent)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                ) : null}
              </div>
            </Card>
          ) : null}
        </div>

        <section className="card quote-result" aria-label="This quote" aria-busy={pricing}>
          <div className="card-head">
            <div>
              <h3>This quote</h3>
              <p>
                {HOTEL_CHOICE_LABELS[choice]}, {fields.place}, {transport ? `${fields.days} days` : `${fields.nights} nights`}, {fields.adults} adults{pricing ? " · pricing…" : ""}
              </p>
            </div>
          </div>
          <div className="card-body" aria-live="polite">
            {priced && "error" in priced ? <Alert tone="warning" title="This quote cannot be priced yet" role="status">{priced.error}</Alert> : null}
            {result ? (
              <>
                <dl className="sum">
                  {result.lines.map((line, index) => (
                    <Fragment key={`${index}-${line.label}`}>
                      <dt>
                        {line.label}
                        {line.working ? <span className="help sum-working">{line.working}</span> : null}
                      </dt>
                      <dd>{rupees(line.amount)}</dd>
                    </Fragment>
                  ))}
                  <dt className="sum-sub">Subtotal</dt>
                  <dd className="sum-sub">{rupees(result.subtotal)}</dd>
                  <dt>Profit, {result.seasonPercent} percent</dt>
                  <dd>{rupees(result.profit)}</dd>
                  {result.seasonName ? (
                    <>
                      <dt>Season</dt>
                      <dd>{result.seasonName}</dd>
                    </>
                  ) : null}
                  <dt className="sum-total">Guest total</dt>
                  <dd className="sum-total">{rupees(result.total)}</dd>
                  {result.averageNightly ? (
                    <>
                      <dt>Average nightly rate</dt>
                      <dd>{rupees(result.averageNightly)}</dd>
                      <dt>Hotel grade</dt>
                      <dd>
                        {result.averageGrade}
                        {result.nearestGrade ? " (nearest)" : ""}
                      </dd>
                    </>
                  ) : null}
                </dl>
                {result.totals ? (
                  <dl className="sum quote-choices" aria-label="Guest total for each hotel choice">
                    {HOTEL_CHOICES.map((each) => {
                      const total = result.totals?.[each];
                      return (
                        <Fragment key={each}>
                          <dt className={each === result.hotelChoice ? "sum-sub" : undefined}>
                            {HOTEL_CHOICE_LABELS[each]}
                            {each === result.hotelChoice ? " (this quote)" : ""}
                            {total && "error" in total ? <span className="help sum-working">{total.error}</span> : null}
                          </dt>
                          <dd className={each === result.hotelChoice ? "sum-sub" : undefined}>{total && "total" in total ? rupees(total.total) : "Not priced"}</dd>
                        </Fragment>
                      );
                    })}
                  </dl>
                ) : null}
                <p className="help">The guest sees one total, {rupees(result.total)}, with no lines and no profit.</p>
              </>
            ) : !priced ? (
              <p className="help">Pricing…</p>
            ) : null}
          </div>
        </section>
      </div>
      </fieldset>
      <SaveBar label="Save quote" pending={saving} result={saved} hint="Saving keeps this quote with its nights and days." savedLinkLabel="Open the saved quote and its package" />
    </form>
  );
}
