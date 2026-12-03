"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { SavedBy } from "@/components/office/activity";
import { RepeatItem, useKeyedList } from "@/components/office/content/Repeat";
import { Alert } from "@/components/office/ui/Alert";
import { Badge } from "@/components/office/ui/Badge";
import { Button } from "@/components/office/ui/Button";
import { Card } from "@/components/office/ui/Card";
import { Drawer } from "@/components/office/ui/Drawer";
import { Field, helpId } from "@/components/office/ui/Field";
import { Icon } from "@/components/office/ui/Icon";
import { Table } from "@/components/office/ui/Table";
import { postOfficeForm } from "@/lib/http/office-client";
import { DAY_PLAN_LIMITS, DAY_PLAN_PART_LABELS, DAY_PLAN_PARTS, dayFlags, dayHours, hoursText, STOP_LIMITS, type DayPlanPart, type DayPlanRow, type DayPlanSection, type DayPlanStop } from "@/lib/package";

const PATH = "/api/office/day-plans";

const PART_HELP: Record<DayPlanPart, string> = {
  out_air: "The first days of a trip by air.",
  out_road: "The first days of a trip by road.",
  middle: "In order after the way out. A short trip leaves the last ones out, and a long trip adds free days after them.",
  back_air: "The last days of a trip by air.",
  back_road: "The last days of a trip by road.",
};

type Notice = { tone: "success" | "danger"; text: string } | null;

// The drawer edits a new day in a part (null id) or a stored day.
type Editing = { id: number | null; part: DayPlanPart; title: string; overnight: string; pricePlace: string; driveHours: string; sections: DayPlanSection[] } | null;

type HotelNamesLine = { grade: string; names: string; savedBy?: SavedBy };

type DayPlansPanelProps = {
  places: string[];
  place: string;
  days: DayPlanRow[];
  hotelNames: HotelNamesLine[];
  daySavedBy: Record<number, string>;
  // T-59: the options that swap to a day, by day id.
  swapOptions: Record<number, string[]>;
  // T-70 (BR-133): a day over this many hours shows Long day.
  comfortHours: number;
};

// T-58 (BR-105, BR-111, BR-116). Every save goes to POST /api/office/day-plans, which checks the rates
// permission, the place, and every field again.
export function DayPlansPanel({ places, place, days, hotelNames, daySavedBy, swapOptions, comfortHours }: DayPlansPanelProps) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing>(null);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<number | null>(null);
  // T-70: the day whose stops are open in the drawer.
  const [stopsOf, setStopsOf] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, start] = useTransition();

  const post = (form: FormData, label: string, onDone: () => void, onError: (text: string) => void) =>
    start(async () => {
      const result = await postOfficeForm(PATH, form, label);
      if (!result.ok) {
        onError(result.error);
        return;
      }
      onDone();
      setNotice({ tone: "success", text: result.message ?? "Saved." });
      router.refresh();
    });

  const showError = (text: string) => setNotice({ tone: "danger", text });

  const close = () => {
    if (pending) return;
    setEditing(null);
    setError("");
  };

  const openDay = (next: Editing) => {
    setNotice(null);
    setDeleting(null);
    setError("");
    setEditing(next);
  };

  const move = (day: DayPlanRow, direction: "up" | "down") => {
    const form = new FormData();
    form.set("action", "move");
    form.set("id", String(day.id));
    form.set("direction", direction);
    setNotice(null);
    post(form, "Moving day", () => undefined, showError);
  };

  const remove = (day: DayPlanRow) => {
    const form = new FormData();
    form.set("action", "delete");
    form.set("id", String(day.id));
    post(form, "Deleting day", () => setDeleting(null), showError);
  };

  // A plain submit, not a form action, so a refused save keeps what was typed.
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) return;
    const form = new FormData(event.currentTarget);
    form.set("place", place);
    if (editing.id === null) {
      form.set("action", "add");
      form.set("part", editing.part);
    } else {
      form.set("action", "update");
      form.set("id", String(editing.id));
    }
    post(
      form,
      editing.id === null ? "Adding day" : "Saving day",
      () => {
        setEditing(null);
        setError("");
      },
      setError,
    );
  };

  const saveNames = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set("action", "hotel_names");
    form.set("place", place);
    setNotice(null);
    post(form, "Saving hotel names", () => undefined, showError);
  };

  return (
    <div className="stack day-plans">
      <div className="toolbar">
        <label className="label" htmlFor="day-plans-place">
          Place
        </label>
        <select
          className="select"
          id="day-plans-place"
          value={place}
          disabled={pending}
          onChange={(event) => router.push(`/office/rates/day-plans?${new URLSearchParams({ place: event.target.value })}`)}
        >
          {places.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <Alert tone="info" title="How a package uses these days">
        A package has the way out for its travel mode, then the middle days in order, then the way back. Extra days are free days at the last overnight place. {"{ORIGIN}"} in a title or paragraph becomes the trip&apos;s start city.
      </Alert>

      {notice ? <Alert tone={notice.tone} title={notice.text} role={notice.tone === "danger" ? "alert" : "status"} /> : null}

      {DAY_PLAN_PARTS.map((part) => {
        const partDays = days.filter((day) => day.part === part);
        const label = DAY_PLAN_PART_LABELS[part];
        return (
          <Card
            key={part}
            title={label}
            description={PART_HELP[part]}
            flush={partDays.length > 0}
            actions={
              <Button
                size="sm"
                icon="plus"
                disabled={pending || partDays.length >= DAY_PLAN_LIMITS.daysPerPart}
                onClick={() => openDay({ id: null, part, title: "", overnight: "", pricePlace: "", driveHours: "0", sections: [] })}
              >
                Add day<span className="sr-only"> to {label.toLowerCase()}</span>
              </Button>
            }
          >
            {partDays.length === 0 ? (
              <p className="muted">No days yet.</p>
            ) : (
              <Table label={`${place}, ${label.toLowerCase()}`}>
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col">Overnight</th>
                    <th scope="col">Hours</th>
                    <th scope="col">Paragraphs</th>
                    <th scope="col" className="r">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {partDays.map((day, index) => {
                    const name = `day ${index + 1}, ${day.title}`;
                    return (
                      <tr key={day.id}>
                        {/* The title is the first cell, so on a phone it heads the row's card. */}
                        <td>
                          <b>
                            <span className="muted">{index + 1}.</span> {day.title}
                          </b>
                          {daySavedBy[day.id] ? <small className="cell-sub">{daySavedBy[day.id]}</small> : null}
                          {/* T-59: a day an option swaps to is left out of the normal middle days. */}
                          {swapOptions[day.id] ? <small className="cell-sub">Only in packages with {swapOptions[day.id].join(" or ")}</small> : null}
                        </td>
                        <td data-label="Overnight">
                          {/* One child, so on a phone the priced-as line stays under the place, not under the label. */}
                          <span>
                            {day.overnight}
                            <small className="cell-sub">Priced as {day.pricePlace ?? "the quote's place"}</small>
                          </span>
                        </td>
                        <td data-label="Hours">
                          <DayHours day={day} comfortHours={comfortHours} />
                        </td>
                        <td data-label="Paragraphs">{day.sections.length ? day.sections.map((section) => section.label).join(", ") : <span className="muted">None</span>}</td>
                        <td data-label="Actions" className="day-tools">
                          <div className="row-tools">
                            {deleting === day.id ? (
                              <div className="alert a-danger" role="alertdialog" aria-label={`Delete ${name}?`}>
                                <Icon name="alert" />
                                <div className="confirm-row">
                                  <b>Delete {day.title}? This cannot be undone.</b>
                                  <Button variant="danger" size="sm" busy={pending} disabled={pending} onClick={() => remove(day)}>
                                    Delete day
                                  </Button>
                                  <Button variant="ghost" size="sm" disabled={pending} onClick={() => setDeleting(null)}>
                                    Cancel
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <Button size="sm" variant="ghost" iconOnly icon="arrowUp" disabled={pending || index === 0} onClick={() => move(day, "up")}>
                                  <span className="sr-only">Move {name} up</span>
                                </Button>
                                <Button size="sm" variant="ghost" iconOnly icon="arrowDown" disabled={pending || index === partDays.length - 1} onClick={() => move(day, "down")}>
                                  <span className="sr-only">Move {name} down</span>
                                </Button>
                                <Button size="sm" variant="ghost" icon="pin" disabled={pending} onClick={() => setStopsOf(day.id)}>
                                  Stops<span className="sr-only"> {name}</span>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  icon="edit"
                                  disabled={pending}
                                  onClick={() => openDay({ id: day.id, part, title: day.title, overnight: day.overnight, pricePlace: day.pricePlace ?? "", driveHours: String(day.driveHours), sections: day.sections })}
                                >
                                  Edit<span className="sr-only"> {name}</span>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  icon="trash"
                                  disabled={pending}
                                  onClick={() => {
                                    setNotice(null);
                                    setDeleting(day.id);
                                  }}
                                >
                                  Delete<span className="sr-only"> {name}</span>
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </Card>
        );
      })}

      <Card
        title="Hotel names"
        description="One line for each grade, shown on the package, such as Hotel Himalaya – Kesar Place Skardu. A package joins the lines of the places its nights are priced at. Leave a line blank to leave it out."
      >
        <div className="stack">
          {hotelNames.map((line) => {
            const id = `hotel-names-${line.grade.replace(/\s+/g, "-").toLowerCase()}`;
            return (
              <form className="hotel-names-row" key={line.grade} onSubmit={saveNames} aria-busy={pending || undefined}>
                <input type="hidden" name="grade" value={line.grade} />
                <Field id={id} label={line.grade} help={line.savedBy?.text}>
                  <input
                    className="input"
                    id={id}
                    name="names"
                    defaultValue={line.names}
                    maxLength={DAY_PLAN_LIMITS.hotelNames}
                    autoComplete="off"
                    disabled={pending}
                    aria-describedby={line.savedBy ? helpId(id) : undefined}
                  />
                </Field>
                <Button type="submit" size="md" disabled={pending}>
                  Save<span className="sr-only"> {line.grade} hotel names</span>
                </Button>
              </form>
            );
          })}
        </div>
      </Card>

      <StopsDrawer day={days.find((day) => day.id === stopsOf) ?? null} comfortHours={comfortHours} place={place} pending={pending} post={post} onClose={() => setStopsOf(null)} />

      <Drawer
        open={editing !== null}
        title={editing ? (editing.id === null ? `Add a day to ${DAY_PLAN_PART_LABELS[editing.part].toLowerCase()}` : `Edit ${editing.title}`) : ""}
        description={place}
        onClose={close}
      >
        {editing ? <DayForm key={editing.id ?? `new-${editing.part}`} editing={editing} places={places} error={error} pending={pending} onSubmit={save} onCancel={close} /> : null}
      </Drawer>
    </div>
  );
}

type DayFormProps = {
  editing: NonNullable<Editing>;
  places: string[];
  error: string;
  pending: boolean;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
};

// Its own component, so each day opens with its own paragraphs.
function DayForm({ editing, places, error, pending, onSubmit, onCancel }: DayFormProps) {
  const sections = useKeyedList<DayPlanSection>(editing.sections);
  return (
    <form className="stack" onSubmit={onSubmit} aria-busy={pending || undefined}>
      {error ? (
        <Alert tone="danger" title="Not saved" role="alert">
          {error}
        </Alert>
      ) : null}
      <fieldset className="form-lock" disabled={pending}>
        <div className="stack">
          <Field id="day-title" label="Title" help={`Up to ${DAY_PLAN_LIMITS.title} characters, such as {ORIGIN} to Skardu.`}>
            <input className="input" id="day-title" name="title" defaultValue={editing.title} maxLength={DAY_PLAN_LIMITS.title} required autoComplete="off" aria-describedby={helpId("day-title")} />
          </Field>
          <Field id="day-overnight" label="Overnight place" help={`Shown on the package, up to ${DAY_PLAN_LIMITS.overnight} characters, such as Skardu or Khaplu.`}>
            <input className="input" id="day-overnight" name="overnight" defaultValue={editing.overnight} maxLength={DAY_PLAN_LIMITS.overnight} required autoComplete="off" aria-describedby={helpId("day-overnight")} />
          </Field>
          <Field id="day-price-place" label="Priced as" optional help="The rate place this night is priced at, and whose hotel names the package shows. Blank uses the quote's own place.">
            <select className="select" id="day-price-place" name="pricePlace" defaultValue={editing.pricePlace} aria-describedby={helpId("day-price-place")}>
              <option value="">The quote&apos;s place</option>
              {places.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="day-drive-hours" label="Drive hours" help={`The hours of driving that day, from 0 to ${STOP_LIMITS.maxHours}, in half hours, such as 3 or 4.5.`}>
            <input className="input" id="day-drive-hours" name="driveHours" inputMode="decimal" defaultValue={editing.driveHours} required autoComplete="off" aria-describedby={helpId("day-drive-hours")} />
          </Field>
          <div className="repeat">
            {sections.items.map((section, index) => (
              <RepeatItem key={section.key} label="Paragraph" index={index} count={sections.items.length} onMove={(step) => sections.move(section.key, step)} onRemove={() => sections.remove(section.key)}>
                <Field id={`day-section-${section.key}-label`} label="Label" help={`Such as Morning, Afternoon, or Evening. Up to ${DAY_PLAN_LIMITS.label} characters.`}>
                  <input
                    className="input"
                    id={`day-section-${section.key}-label`}
                    name="sectionLabel"
                    value={section.value.label}
                    maxLength={DAY_PLAN_LIMITS.label}
                    autoComplete="off"
                    aria-describedby={helpId(`day-section-${section.key}-label`)}
                    onChange={(event) => sections.update(section.key, { label: event.target.value })}
                  />
                </Field>
                <Field id={`day-section-${section.key}-text`} label="Text">
                  <textarea
                    className="textarea"
                    id={`day-section-${section.key}-text`}
                    name="sectionText"
                    rows={4}
                    value={section.value.text}
                    maxLength={DAY_PLAN_LIMITS.text}
                    onChange={(event) => sections.update(section.key, { text: event.target.value })}
                  />
                </Field>
              </RepeatItem>
            ))}
          </div>
          <div>
            <Button variant="ghost" icon="plus" disabled={sections.items.length >= DAY_PLAN_LIMITS.sections} onClick={() => sections.add({ label: "", text: "" })}>
              Add paragraph
            </Button>
            <p className="help">Up to {DAY_PLAN_LIMITS.sections} paragraphs a day.</p>
          </div>
        </div>
      </fieldset>
      <div className="row-tools">
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={pending} busy={pending}>
          {editing.id === null ? "Add day" : "Save day"}
        </Button>
      </div>
    </form>
  );
}

// T-70 (BR-132, BR-133): a day's total and its badges. The total, Long day, and Rushed day come from
// dayHours and dayFlags, the same ones the Package tab and the document use.
function DayHours({ day, comfortHours }: { day: DayPlanRow; comfortHours: number }) {
  const total = dayHours(day);
  const flags = dayFlags(day, comfortHours);
  if (total === 0 && day.stops.length === 0) return <span className="muted">Not set</span>;
  return (
    <span>
      <b>{hoursText(total)}</b>
      <small className="cell-sub">
        {hoursText(day.driveHours)} driving, {day.stops.length} {day.stops.length === 1 ? "stop" : "stops"}
      </small>
      {flags.long || flags.rushed ? (
        <span className="badge-row">
          {flags.long ? <Badge tone="warning">Long day</Badge> : null}
          {flags.rushed ? <Badge tone="warning">Rushed day</Badge> : null}
        </span>
      ) : null}
    </span>
  );
}

type PostStop = (form: FormData, label: string, onDone: () => void, onError: (text: string) => void) => void;
type StopEditing = { id: number | null; name: string; hours: string; extra: boolean; ticket: string } | null;

// T-70: the stops of one day. Each add, change, delete, and move is its own save, with its own
// activity row. The server checks the name, the hours, and the 12 stop limit again.
function StopsDrawer({ day, comfortHours, place, pending, post, onClose }: { day: DayPlanRow | null; comfortHours: number; place: string; pending: boolean; post: PostStop; onClose: () => void }) {
  const [editing, setEditing] = useState<StopEditing>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [error, setError] = useState("");

  const send = (form: FormData, label: string, onDone: () => void) => {
    setError("");
    post(form, label, onDone, setError);
  };

  const close = () => {
    if (pending) return;
    setEditing(null);
    setDeleting(null);
    setError("");
    onClose();
  };

  const move = (stop: DayPlanStop, direction: "up" | "down") => {
    const form = new FormData();
    form.set("action", "stop_move");
    form.set("id", String(stop.id));
    form.set("direction", direction);
    send(form, "Moving stop", () => undefined);
  };

  const remove = (stop: DayPlanStop) => {
    const form = new FormData();
    form.set("action", "stop_delete");
    form.set("id", String(stop.id));
    send(form, "Deleting stop", () => setDeleting(null));
  };

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!day) return;
    const form = new FormData(event.currentTarget);
    if (editing?.id == null) {
      form.set("action", "stop_add");
      form.set("dayId", String(day.id));
    } else {
      form.set("action", "stop_update");
      form.set("id", String(editing.id));
    }
    send(form, editing?.id == null ? "Adding stop" : "Saving stop", () => setEditing(null));
  };

  const flags = day ? dayFlags(day, comfortHours) : null;
  const form = editing ?? { id: null, name: "", hours: "1", extra: false, ticket: "" };
  return (
    <Drawer
      open={day !== null}
      title={day ? `Stops: ${day.title}` : ""}
      description={place}
      badge={
        day && flags ? (
          <>
            {flags.long ? <Badge tone="warning">Long day</Badge> : null}
            {flags.rushed ? <Badge tone="warning">Rushed day</Badge> : null}
          </>
        ) : null
      }
      onClose={close}
    >
      {day ? (
        <div className="stack">
          {error ? (
            <Alert tone="danger" title="Not saved" role="alert">
              {error}
            </Alert>
          ) : null}
          <p>
            <b>Day total: {hoursText(dayHours(day))}</b>
            <br />
            <span className="muted">
              {hoursText(day.driveHours)} driving, and {hoursText(dayHours(day) - day.driveHours)} at the stops. A day over {hoursText(comfortHours)} shows Long day, and a day with an extra stop shows Rushed day.
            </span>
          </p>
          {day.stops.length === 0 ? (
            <p className="muted">No stops yet.</p>
          ) : (
            <ol className="stop-list">
              {day.stops.map((stop, index) => {
                const label = `stop ${index + 1}, ${stop.name}`;
                return (
                  <li key={stop.id}>
                    <span>
                      <b>{stop.name}</b>
                      <small className="cell-sub">
                        {hoursText(stop.hours)}
                        {stop.extra ? " · Extra stop" : ""}
                        {stop.ticket > 0 ? ` · Ticket Rs ${stop.ticket.toLocaleString("en-US")}` : ""}
                      </small>
                    </span>
                    {deleting === stop.id ? (
                      <div className="alert a-danger" role="alertdialog" aria-label={`Delete ${label}?`}>
                        <Icon name="alert" />
                        <div className="confirm-row">
                          <b>Delete {stop.name}?</b>
                          <Button variant="danger" size="sm" busy={pending} disabled={pending} onClick={() => remove(stop)}>
                            Delete stop
                          </Button>
                          <Button variant="ghost" size="sm" disabled={pending} onClick={() => setDeleting(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <span className="row-tools">
                        <Button size="sm" variant="ghost" iconOnly icon="arrowUp" disabled={pending || index === 0} onClick={() => move(stop, "up")}>
                          <span className="sr-only">Move {label} up</span>
                        </Button>
                        <Button size="sm" variant="ghost" iconOnly icon="arrowDown" disabled={pending || index === day.stops.length - 1} onClick={() => move(stop, "down")}>
                          <span className="sr-only">Move {label} down</span>
                        </Button>
                        <Button size="sm" variant="ghost" icon="edit" disabled={pending} onClick={() => setEditing({ id: stop.id, name: stop.name, hours: String(stop.hours), extra: stop.extra, ticket: stop.ticket > 0 ? String(stop.ticket) : "" })}>
                          Edit<span className="sr-only"> {label}</span>
                        </Button>
                        <Button size="sm" variant="ghost" icon="trash" disabled={pending} onClick={() => setDeleting(stop.id)}>
                          Delete<span className="sr-only"> {label}</span>
                        </Button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <form className="stack" key={form.id ?? `new-${day.stops.length}`} onSubmit={save} aria-busy={pending || undefined}>
            <fieldset className="form-lock" disabled={pending}>
              <div className="stack">
                <b>{form.id === null ? "Add a stop" : "Change the stop"}</b>
                <Field id="stop-name" label="Name" help={`Up to ${STOP_LIMITS.name} characters, such as Shangrila.`}>
                  <input className="input" id="stop-name" name="name" defaultValue={form.name} maxLength={STOP_LIMITS.name} required autoComplete="off" aria-describedby={helpId("stop-name")} />
                </Field>
                <Field id="stop-hours" label="Hours at the stop" help={`From 0 to ${STOP_LIMITS.maxHours}, in half hours, such as 1.5.`}>
                  <input className="input" id="stop-hours" name="hours" inputMode="decimal" defaultValue={form.hours} required autoComplete="off" aria-describedby={helpId("stop-hours")} />
                </Field>
                <Field id="stop-ticket" label="Entry ticket (optional)" help="Rupees for each adult and each child, such as 1500. Infants are free. Leave blank for no ticket.">
                  <input className="input" id="stop-ticket" name="ticket" inputMode="numeric" defaultValue={form.ticket} autoComplete="off" aria-describedby={helpId("stop-ticket")} />
                </Field>
                <label className="check">
                  <input type="checkbox" name="extra" defaultChecked={form.extra} />
                  <span>
                    Extra stop
                    <small>An extra stop makes the day Rushed. The package document does not show it.</small>
                  </span>
                </label>
              </div>
            </fieldset>
            <div className="row-tools">
              {editing ? (
                <Button variant="ghost" disabled={pending} onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              ) : null}
              <Button variant="primary" type="submit" disabled={pending || (form.id === null && day.stops.length >= STOP_LIMITS.stops)} busy={pending}>
                {form.id === null ? "Add stop" : "Save stop"}
              </Button>
            </div>
            {form.id === null && day.stops.length >= STOP_LIMITS.stops ? <p className="help">A day can have up to {STOP_LIMITS.stops} stops.</p> : null}
          </form>
        </div>
      ) : null}
    </Drawer>
  );
}
