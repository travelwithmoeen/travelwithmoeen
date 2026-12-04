"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/components/office/ui/Alert";
import { Button } from "@/components/office/ui/Button";
import { Drawer } from "@/components/office/ui/Drawer";
import { Field, helpId } from "@/components/office/ui/Field";
import type { IconName } from "@/components/office/ui/Icon";
import { postOfficeForm } from "@/lib/http/office-client";
import { AIR_RATE_CITY, HOTEL_GRADES } from "@/lib/quote";

type DrawerFormProps = {
  kind: string;
  button: string;
  icon: IconName;
  title: string;
  description: string;
  submit: string;
  // The office top bar label while the save runs, such as "Adding hotel rate" (BR-98).
  busyLabel: string;
  // Shown beside the buttons after a save, such as "Hotel rate added: Khaplu, Air, Deluxe."
  onSaved: (message: string) => void;
  children: React.ReactNode;
};

// A button that opens a drawer with one form. The form posts to POST /api/office/rates with its kind,
// and the server checks every field and the role. A refused save keeps the drawer open with what was
// typed. A saved one closes it and reloads the rates.
function DrawerForm({ kind, button, icon, title, description, submit, busyLabel, onSaved, children }: DrawerFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const close = () => {
    if (pending) return;
    setOpen(false);
    setError("");
  };

  // A plain submit, not a form action: a form action resets the fields, which would hide what the
  // server refused.
  const send = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => {
      const result = await postOfficeForm("/api/office/rates", form, busyLabel);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setError("");
      onSaved(result.message ?? "Saved.");
      router.refresh();
    });
  };

  return (
    <>
      <Button icon={icon} onClick={() => setOpen(true)}>
        {button}
      </Button>
      <Drawer open={open} title={title} description={description} onClose={close}>
        <form className="stack" onSubmit={send} aria-busy={pending}>
          <input type="hidden" name="kind" value={kind} />
          {error ? <Alert tone="danger" title="Not saved" role="alert">{error}</Alert> : null}
          {/* The fields are locked while the save runs, as on every office form (T-50). */}
          <fieldset className="form-lock" disabled={pending}>
            <div className="form-grid">{children}</div>
          </fieldset>
          <div className="row-tools">
            <Button variant="ghost" disabled={pending} onClick={close}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={pending} busy={pending}>
              {submit}
            </Button>
          </div>
        </form>
      </Drawer>
    </>
  );
}

function MoneyField({ id, name, label, defaultValue = "", help }: { id: string; name: string; label: string; defaultValue?: string; help?: string }) {
  return (
    <Field id={id} label={label} help={help}>
      <span className="money">
        <span className="affix" aria-hidden="true">
          Rs
        </span>
        <input className="input" id={id} name={name} inputMode="numeric" autoComplete="off" defaultValue={defaultValue} aria-describedby={help ? helpId(id) : undefined} required />
      </span>
    </Field>
  );
}

function Check({ name, label, defaultChecked = false }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} />
      <span>{label}</span>
    </label>
  );
}

// Air, then the start cities that start road trips. A rate row starts from one of these.
function CitySelect({ id, cities }: { id: string; cities: string[] }) {
  return (
    <Field id={id} label="Start city" help="Air is for air trips from every start city.">
      <select className="select" id={id} name="startCity" defaultValue={cities[0] ?? AIR_RATE_CITY} aria-describedby={helpId(id)}>
        {cities.map((city) => (
          <option key={city} value={city}>
            {city}
          </option>
        ))}
        <option value={AIR_RATE_CITY}>Air</option>
      </select>
    </Field>
  );
}

// The buttons above a rate table, and the last saved message.
function Actions({ children, message }: { children: React.ReactNode; message: string }) {
  return (
    <div className="stack">
      <div className="row-tools">{children}</div>
      {message ? <Alert tone="success" title={message} role="status" /> : null}
    </div>
  );
}

type RateDrawerProps = {
  // Every place on a hotel rate, a vehicle rate, or a jeep line.
  places: string[];
  // The start cities that start road trips.
  roadCities: string[];
  // The rate places the website package builder offers, from data/calculator-options.ts.
  websitePlaces: string[];
};

function RenamePlace({ places, websitePlaces, onSaved }: { places: string[]; websitePlaces: string[]; onSaved: (message: string) => void }) {
  const [chosen, setChosen] = useState(places[0] ?? "");
  // The website package builder keeps its own list of places in code, so a rename of one of these
  // stops its website quotes until a developer updates the list.
  // The choice is kept while the drawer is closed. After a rename it can name a place that is no
  // longer in the list, and the select then shows the first place. So the place shown, the place
  // sent, and the warning all use the same current place, worked out from the list.
  const current = places.includes(chosen) ? chosen : (places[0] ?? "");
  const onWebsite = websitePlaces.includes(current);
  return (
    <DrawerForm
      kind="place_rename"
      button="Rename a place"
      icon="edit"
      title="Rename a place"
      description="Renames the place on every hotel rate, vehicle rate, and jeep line in one save. A public Places page is not changed."
      submit="Rename place"
      busyLabel="Renaming place"
      onSaved={onSaved}
    >
      <Field id="rename-place" label="Place">
        <select className="select" id="rename-place" name="place" value={current} onChange={(event) => setChosen(event.target.value)}>
          {places.map((place) => (
            <option key={place} value={place}>
              {place}
            </option>
          ))}
        </select>
      </Field>
      <div className="field full" aria-live="polite">
        {onWebsite ? (
          <Alert tone="warning" title="The website package builder uses this place">
            After a rename, website quotes for {current} stop working until the developer updates the builder.
          </Alert>
        ) : null}
      </div>
      <Field
        id="rename-name"
        label="New name"
        help="Tour prices use each tour's Region, so change the Region on those tours too. The package builder on the website keeps its own list of places; ask the developer to update it after a rename."
      >
        <input className="input" id="rename-name" name="name" autoComplete="off" required aria-describedby={helpId("rename-name")} />
      </Field>
    </DrawerForm>
  );
}

// BR-90: the Hotels tab. A new place name adds the place with this, its first hotel rate.
export function HotelRateDrawers({ places, roadCities, websitePlaces }: RateDrawerProps) {
  const [message, setMessage] = useState("");
  return (
    <Actions message={message}>
      <DrawerForm
        kind="hotel_rate_add"
        button="Add rate"
        icon="plus"
        title="Add a hotel rate"
        description="One place, start city, and grade. Type a new place name to add the place."
        submit="Add hotel rate"
        busyLabel="Adding hotel rate"
        onSaved={setMessage}
      >
        <Field id="add-hotel-place" label="Place" help="Choose a place or type a new one.">
          <input className="input" id="add-hotel-place" name="place" list="add-hotel-places" autoComplete="off" required aria-describedby={helpId("add-hotel-place")} />
          <datalist id="add-hotel-places">
            {places.map((place) => (
              <option key={place} value={place} />
            ))}
          </datalist>
        </Field>
        <CitySelect id="add-hotel-city" cities={roadCities} />
        <Field id="add-hotel-grade" label="Grade">
          <select className="select" id="add-hotel-grade" name="grade" defaultValue="Deluxe">
            {HOTEL_GRADES.map((grade) => (
              <option key={grade} value={grade}>
                {grade}
              </option>
            ))}
          </select>
        </Field>
        <MoneyField id="add-hotel-twin" name="twin" label="Twin, per room per night" />
        <MoneyField id="add-hotel-triple" name="triple" label="3-share, per room per night" />
        <Field id="add-hotel-name" label="Hotel" optional>
          <input className="input" id="add-hotel-name" name="hotelName" autoComplete="off" />
        </Field>
        <div className="field full">
          <Check name="offered" label="Offered on quotes" defaultChecked />
        </div>
      </DrawerForm>
      <RenamePlace places={places} websitePlaces={websitePlaces} onSaved={setMessage} />
    </Actions>
  );
}

// BR-90: the Vehicles tab. A vehicle rate is added to a place that already has rates.
export function VehicleRateDrawers({ places, roadCities, websitePlaces, vehicles }: RateDrawerProps & { vehicles: string[] }) {
  const [message, setMessage] = useState("");
  return (
    <Actions message={message}>
      <DrawerForm
        kind="vehicle_rate_add"
        button="Add rate"
        icon="plus"
        title="Add a vehicle rate"
        description="One vehicle for a place and start city. Add a new place on the Hotels tab first, with its first hotel rate."
        submit="Add vehicle rate"
        busyLabel="Adding vehicle rate"
        onSaved={setMessage}
      >
        <Field id="add-vehicle-place" label="Place">
          <select className="select" id="add-vehicle-place" name="place" defaultValue={places[0] ?? ""}>
            {places.map((place) => (
              <option key={place} value={place}>
                {place}
              </option>
            ))}
          </select>
        </Field>
        <CitySelect id="add-vehicle-city" cities={roadCities} />
        <Field id="add-vehicle-name" label="Vehicle" help="Choose a vehicle or type a new one.">
          <input className="input" id="add-vehicle-name" name="vehicle" list="add-vehicle-names" autoComplete="off" required aria-describedby={helpId("add-vehicle-name")} />
          <datalist id="add-vehicle-names">
            {vehicles.map((vehicle) => (
              <option key={vehicle} value={vehicle} />
            ))}
          </datalist>
        </Field>
        <Field id="add-vehicle-seats" label="Seats">
          <input className="input" id="add-vehicle-seats" name="seats" inputMode="numeric" autoComplete="off" required />
        </Field>
        <MoneyField id="add-vehicle-rent" name="rent" label="Rent, per day" />
        <MoneyField id="add-vehicle-fuel" name="fuel" label="Fuel, per day" />
        <MoneyField id="add-vehicle-toll" name="toll" label="Toll, per trip" />
        <div className="field full">
          <Check name="live" label="On for quotes" defaultChecked />
        </div>
      </DrawerForm>
      <RenamePlace places={places} websitePlaces={websitePlaces} onSaved={setMessage} />
    </Actions>
  );
}

// T-72 (BR-136): the Jeep lines tab. A jeep line is added to a place that already has rates. The Owner and the
// Manager add one, and only the Owner deletes one.
export function JeepLineDrawer({ places }: { places: string[] }) {
  const [message, setMessage] = useState("");
  return (
    <Actions message={message}>
      <DrawerForm
        kind="jeep_add"
        button="Add jeep line"
        icon="plus"
        title="Add a jeep line"
        description="A jeep for each group of the line's people, added to every quote for the place and mode while the line is on. To offer one of two jeep products, turn the other off."
        submit="Add jeep line"
        busyLabel="Adding jeep line"
        onSaved={setMessage}
      >
        <Field id="add-jeep-place" label="Place" help="A place that already has rates. Add a new place on the Hotels tab first.">
          <select className="select" id="add-jeep-place" name="place" defaultValue={places[0] ?? ""} aria-describedby={helpId("add-jeep-place")}>
            {places.map((place) => (
              <option key={place} value={place}>
                {place}
              </option>
            ))}
          </select>
        </Field>
        <Field id="add-jeep-mode" label="Mode">
          <select className="select" id="add-jeep-mode" name="mode" defaultValue="both">
            <option value="road">Road</option>
            <option value="air">Air</option>
            <option value="both">Both</option>
          </select>
        </Field>
        <Field id="add-jeep-label" label="Label" help="Up to 80 characters, such as Jeep and permit to Neelum Valley Kashmir.">
          <input className="input" id="add-jeep-label" name="label" maxLength={80} autoComplete="off" required aria-describedby={helpId("add-jeep-label")} />
        </Field>
        <Field id="add-jeep-people" label="People for each jeep" help="From 1 to 20. A group of more people needs more jeeps.">
          <input className="input" id="add-jeep-people" name="people" inputMode="numeric" autoComplete="off" defaultValue="6" required aria-describedby={helpId("add-jeep-people")} />
        </Field>
        <MoneyField id="add-jeep-amount" name="amount" label="Amount, for each jeep" />
        <div className="field full">
          <Check name="live" label="On for quotes" defaultChecked />
        </div>
      </DrawerForm>
    </Actions>
  );
}

// BR-91: the Start cities tab. A start city is not deleted.
export function StartCityDrawer() {
  const [message, setMessage] = useState("");
  return (
    <Actions message={message}>
      <DrawerForm
        kind="start_city"
        button="Add start city"
        icon="plus"
        title="Add a start city"
        description="A road start city needs its own hotel and vehicle rates. Until it has them, no place is offered from it."
        submit="Add start city"
        busyLabel="Adding start city"
        onSaved={setMessage}
      >
        <Field id="add-city-name" label="City">
          <input className="input" id="add-city-name" name="name" autoComplete="off" required />
        </Field>
        <div className="field full quote-checks">
          <Check name="road" label="Starts road trips" defaultChecked />
          <Check name="air" label="Starts air trips" defaultChecked />
        </div>
        <MoneyField id="add-city-air" name="airExtra" label="Air extra, per adult" defaultValue="0" help="Added to the Islamabad ticket." />
        <Field id="add-city-after" label="Long-route extra after this many days" optional help="Road trips only. Leave it blank for no long-route extra.">
          <input className="input" id="add-city-after" name="longRouteAfterDays" inputMode="numeric" autoComplete="off" aria-describedby={helpId("add-city-after")} />
        </Field>
        <MoneyField id="add-city-long" name="longRoutePerVehicleDay" label="Long-route extra, per vehicle per day" defaultValue="0" />
      </DrawerForm>
    </Actions>
  );
}
