"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { RouteKmDesk, VehicleFuelDesk } from "@/components/office/rates/types";
import { Alert } from "@/components/office/ui/Alert";
import { Button } from "@/components/office/ui/Button";
import { Table } from "@/components/office/ui/Table";
import { postOfficeForm } from "@/lib/http/office-client";

type Notice = { tone: "success" | "danger"; text: string } | null;
type VehicleDraft = { fuel: string; kmPerLiter: string };
type RouteDraft = { outAndBack: string; perMiddleDay: string };
type NewRoute = RouteDraft & { place: string; startCity: string; mode: string };

const EMPTY_VEHICLE = { vehicle: "", fuel: "petrol", kmPerLiter: "" };

const routeId = (row: { place: string; startCity: string; mode: string }) => `${row.place}|${row.startCity}|${row.mode}`;

function rupees(value: number | null) {
  return value === null ? "not set" : `Rs ${value.toLocaleString("en-US")}`;
}

// T-74 (BR-141, BR-150): the Fuel tab. Every save goes to POST /api/office/rates, which checks the rates
// permission and every value again.
// The stored key is lower case, such as "gli car". The tab shows it as "Gli Car".
const vehicleLabel = (key: string) => key.replace(/\b\w/g, (letter) => letter.toUpperCase());

export function FuelPanel({
  vehicles,
  routes,
  places,
  cities,
  petrol,
  diesel,
}: {
  vehicles: VehicleFuelDesk[];
  routes: RouteKmDesk[];
  places: string[];
  cities: string[];
  petrol: number | null;
  diesel: number | null;
}) {
  const router = useRouter();
  const [vehicleDrafts, setVehicleDrafts] = useState<Record<string, VehicleDraft>>({});
  const [routeDrafts, setRouteDrafts] = useState<Record<string, RouteDraft>>({});
  const [addedVehicle, setAddedVehicle] = useState(EMPTY_VEHICLE);
  const [addedRoute, setAddedRoute] = useState<NewRoute>({ place: places[0] ?? "", startCity: cities[0] ?? "", mode: "road", outAndBack: "", perMiddleDay: "" });
  const [deleting, setDeleting] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, start] = useTransition();

  const vehicleDraft = (row: VehicleFuelDesk): VehicleDraft => vehicleDrafts[row.vehicle] ?? { fuel: row.fuel, kmPerLiter: String(row.kmPerLiter) };
  const routeDraft = (row: RouteKmDesk): RouteDraft => routeDrafts[routeId(row)] ?? { outAndBack: String(row.outAndBack), perMiddleDay: String(row.perMiddleDay) };

  const send = (values: Record<string, string>, label: string, onDone: () => void = () => undefined) => {
    setNotice(null);
    const form = new FormData();
    for (const [key, value] of Object.entries(values)) form.set(key, value);
    start(async () => {
      const result = await postOfficeForm("/api/office/rates", form, label);
      if (!result.ok) {
        setNotice({ tone: "danger", text: result.error });
        return;
      }
      onDone();
      setNotice({ tone: "success", text: result.message ?? "Saved." });
      router.refresh();
    });
  };

  const clear = <T,>(set: (update: (current: Record<string, T>) => Record<string, T>) => void, key: string) =>
    set((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });

  const confirm = (title: string, run: () => void) => (
    <div className="alert a-danger" role="alertdialog" aria-label={title}>
      <div className="confirm-row">
        <b>{title} This cannot be undone.</b>
        <Button variant="danger" size="sm" busy={pending} disabled={pending} onClick={run}>
          Delete
        </Button>
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => setDeleting(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );

  const fuelSelect = (value: string, set: (value: string) => void, label: string) => (
    <select className="select" aria-label={label} value={value} onChange={(event) => set(event.target.value)}>
      <option value="petrol">Petrol</option>
      <option value="diesel">Diesel</option>
    </select>
  );

  return (
    <div className="stack">
      <Alert tone="info" title="Fuel by kilometers">
        With a route, the day&apos;s vehicle, and that vehicle&apos;s fuel price all set, each day&apos;s fuel is its kilometers times the price per liter, divided by the vehicle&apos;s kilometers per liter, rounded up to the rupee. It replaces the daily fuel of the vehicle rate for that day. Day 1 and the last day each take half the kilometers out and back, and each day in between takes the middle-day kilometers. With no price, no route, or no vehicle here, the daily fuel stays. A jeep day and an Other vehicle keep the fuel typed on the quote. Prices today: petrol {rupees(petrol)}, diesel {rupees(diesel)}. Change them on the <Link href="/office/rates/rules">Pricing rules</Link> tab.
      </Alert>

      {notice ? <Alert tone={notice.tone} title={notice.text} role={notice.tone === "danger" ? "alert" : "status"} /> : null}

      <Table label="Vehicle fuel">
        <thead>
          <tr>
            <th scope="col">Vehicle</th>
            <th scope="col">Fuel</th>
            <th scope="col">Kilometers per liter</th>
            <th scope="col" className="r">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {vehicles.map((row) => {
            const value = vehicleDraft(row);
            const change = (values: Partial<VehicleDraft>) => setVehicleDrafts((current) => ({ ...current, [row.vehicle]: { ...value, ...values } }));
            return (
              <tr key={row.vehicle}>
                <td data-label="Vehicle">{vehicleLabel(row.vehicle)}</td>
                <td data-label="Fuel">{fuelSelect(value.fuel, (fuel) => change({ fuel }), `Fuel of ${vehicleLabel(row.vehicle)}`)}</td>
                <td data-label="Kilometers per liter">
                  <input className="input" aria-label={`Kilometers per liter of ${vehicleLabel(row.vehicle)}`} inputMode="decimal" size={5} autoComplete="off" value={value.kmPerLiter} onChange={(event) => change({ kmPerLiter: event.target.value })} />
                </td>
                <td data-label="Actions" className="day-tools">
                  {deleting === `v:${row.vehicle}` ? (
                    confirm(`Delete the fuel of ${vehicleLabel(row.vehicle)}?`, () => send({ kind: "vehicle_fuel_delete", vehicle: row.vehicle }, "Deleting vehicle fuel", () => setDeleting(null)))
                  ) : (
                    <div className="row-tools">
                      <Button size="sm" variant="primary" disabled={pending} onClick={() => send({ kind: "vehicle_fuel_save", vehicle: row.vehicle, ...value }, "Saving vehicle fuel", () => clear(setVehicleDrafts, row.vehicle))}>
                        Save<span className="sr-only"> {vehicleLabel(row.vehicle)}</span>
                      </Button>
                      <Button size="sm" variant="ghost" icon="trash" disabled={pending} onClick={() => { setNotice(null); setDeleting(`v:${row.vehicle}`); }}>
                        Delete<span className="sr-only"> {vehicleLabel(row.vehicle)}</span>
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
          <tr>
            <td data-label="Vehicle">
              <input className="input" aria-label="New vehicle" maxLength={100} autoComplete="off" placeholder="Vehicle name, such as Hiace" value={addedVehicle.vehicle} onChange={(event) => setAddedVehicle((current) => ({ ...current, vehicle: event.target.value }))} />
            </td>
            <td data-label="Fuel">{fuelSelect(addedVehicle.fuel, (fuel) => setAddedVehicle((current) => ({ ...current, fuel })), "Fuel of the new vehicle")}</td>
            <td data-label="Kilometers per liter">
              <input className="input" aria-label="Kilometers per liter of the new vehicle" inputMode="decimal" size={5} autoComplete="off" value={addedVehicle.kmPerLiter} onChange={(event) => setAddedVehicle((current) => ({ ...current, kmPerLiter: event.target.value }))} />
            </td>
            <td data-label="Actions" className="day-tools">
              <Button size="sm" variant="primary" icon="plus" disabled={pending} onClick={() => send({ kind: "vehicle_fuel_save", ...addedVehicle }, "Adding vehicle fuel", () => setAddedVehicle(EMPTY_VEHICLE))}>
                Add vehicle
              </Button>
            </td>
          </tr>
        </tbody>
      </Table>

      <Table label="Route kilometers">
        <thead>
          <tr>
            <th scope="col">Place</th>
            <th scope="col">Start city</th>
            <th scope="col">Trip</th>
            <th scope="col">Kilometers out and back</th>
            <th scope="col">Kilometers, each middle day</th>
            <th scope="col" className="r">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {routes.map((row) => {
            const id = routeId(row);
            const value = routeDraft(row);
            const change = (values: Partial<RouteDraft>) => setRouteDrafts((current) => ({ ...current, [id]: { ...value, ...values } }));
            const name = `${row.place} from ${row.startCity}, ${row.mode}`;
            return (
              <tr key={id}>
                <td data-label="Place">{row.place}</td>
                <td data-label="Start city">{row.startCity}</td>
                <td data-label="Trip">{row.mode === "air" ? "Air" : "Road"}</td>
                <td data-label="Kilometers out and back">
                  <input className="input" aria-label={`Kilometers out and back, ${name}`} inputMode="numeric" size={7} autoComplete="off" value={value.outAndBack} onChange={(event) => change({ outAndBack: event.target.value })} />
                </td>
                <td data-label="Kilometers, each middle day">
                  <input className="input" aria-label={`Kilometers for each middle day, ${name}`} inputMode="numeric" size={7} autoComplete="off" value={value.perMiddleDay} onChange={(event) => change({ perMiddleDay: event.target.value })} />
                </td>
                <td data-label="Actions" className="day-tools">
                  {deleting === `r:${id}` ? (
                    confirm(`Delete the route ${name}?`, () => send({ kind: "route_km_delete", place: row.place, startCity: row.startCity, mode: row.mode }, "Deleting route", () => setDeleting(null)))
                  ) : (
                    <div className="row-tools">
                      <Button size="sm" variant="primary" disabled={pending} onClick={() => send({ kind: "route_km_save", place: row.place, startCity: row.startCity, mode: row.mode, ...value }, "Saving route", () => clear(setRouteDrafts, id))}>
                        Save<span className="sr-only"> {name}</span>
                      </Button>
                      <Button size="sm" variant="ghost" icon="trash" disabled={pending} onClick={() => { setNotice(null); setDeleting(`r:${id}`); }}>
                        Delete<span className="sr-only"> {name}</span>
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
          <tr>
            <td data-label="Place">
              <select className="select" aria-label="Place of the new route" value={addedRoute.place} onChange={(event) => setAddedRoute((current) => ({ ...current, place: event.target.value }))}>
                {places.map((place) => (
                  <option key={place} value={place}>
                    {place}
                  </option>
                ))}
              </select>
            </td>
            <td data-label="Start city">
              {addedRoute.mode === "air" ? (
                "Air"
              ) : (
                <select className="select" aria-label="Start city of the new route" value={addedRoute.startCity} onChange={(event) => setAddedRoute((current) => ({ ...current, startCity: event.target.value }))}>
                  {cities.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              )}
            </td>
            <td data-label="Trip">
              <select className="select" aria-label="Trip of the new route" value={addedRoute.mode} onChange={(event) => setAddedRoute((current) => ({ ...current, mode: event.target.value }))}>
                <option value="road">Road</option>
                <option value="air">Air</option>
              </select>
            </td>
            <td data-label="Kilometers out and back">
              <input className="input" aria-label="Kilometers out and back, new route" inputMode="numeric" size={7} autoComplete="off" value={addedRoute.outAndBack} onChange={(event) => setAddedRoute((current) => ({ ...current, outAndBack: event.target.value }))} />
            </td>
            <td data-label="Kilometers, each middle day">
              <input className="input" aria-label="Kilometers for each middle day, new route" inputMode="numeric" size={7} autoComplete="off" value={addedRoute.perMiddleDay} onChange={(event) => setAddedRoute((current) => ({ ...current, perMiddleDay: event.target.value }))} />
            </td>
            <td data-label="Actions" className="day-tools">
              <Button
                size="sm"
                variant="primary"
                icon="plus"
                disabled={pending}
                onClick={() =>
                  send({ kind: "route_km_save", ...addedRoute, startCity: addedRoute.mode === "air" ? "Air" : addedRoute.startCity }, "Adding route", () => setAddedRoute((current) => ({ ...current, outAndBack: "", perMiddleDay: "" })))
                }
              >
                Add route
              </Button>
            </td>
          </tr>
        </tbody>
      </Table>
    </div>
  );
}
