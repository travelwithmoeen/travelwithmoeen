"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/components/office/ui/Alert";
import { Button } from "@/components/office/ui/Button";
import { EmptyState } from "@/components/office/ui/EmptyState";
import { Table } from "@/components/office/ui/Table";
import { postOfficeForm } from "@/lib/http/office-client";
import { MONTH_NAMES, SEASON_NAME_MAX, type SeasonPlan } from "@/lib/seasons";

type Notice = { tone: "success" | "danger"; text: string } | null;

// The typed values of one season. The margin is blank for no margin of its own.
type Draft = { name: string; fromMonth: string; fromDay: string; toMonth: string; toDay: string; margin: string };

const EMPTY: Draft = { name: "", fromMonth: "1", fromDay: "1", toMonth: "1", toDay: "31", margin: "" };

function draftOf(plan: SeasonPlan): Draft {
  return {
    name: plan.name,
    fromMonth: String(plan.fromMonth),
    fromDay: String(plan.fromDay),
    toMonth: String(plan.toMonth),
    toDay: String(plan.toDay),
    margin: plan.margin === null ? "" : String(plan.margin),
  };
}

// T-73 (BR-139, BR-150): the Seasons tab. Every save goes to POST /api/office/rates, which checks the rates
// permission, every field, and the overlap again inside its transaction.
export function SeasonsPanel({ plans, margin, savedBy }: { plans: SeasonPlan[]; margin: number; savedBy: Record<number, string> }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [added, setAdded] = useState<Draft>(EMPTY);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, start] = useTransition();

  const draft = (plan: SeasonPlan) => drafts[plan.id] ?? draftOf(plan);
  const change = (plan: SeasonPlan, values: Partial<Draft>) => setDrafts((current) => ({ ...current, [plan.id]: { ...draft(plan), ...values } }));

  const send = (kind: string, values: Record<string, string>, label: string, onDone: () => void = () => undefined) => {
    setNotice(null);
    const form = new FormData();
    form.set("kind", kind);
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

  const fields = (value: Draft, set: (values: Partial<Draft>) => void, id: string) => (
    <>
      <td data-label="Season">
        <input className="input" aria-label="Season name" id={`${id}-name`} maxLength={SEASON_NAME_MAX} autoComplete="off" value={value.name} onChange={(event) => set({ name: event.target.value })} />
      </td>
      <td data-label="From">
        <div className="row-tools">
          <input className="input" aria-label="First day" inputMode="numeric" size={2} autoComplete="off" value={value.fromDay} onChange={(event) => set({ fromDay: event.target.value })} />
          <select className="select" aria-label="First month" value={value.fromMonth} onChange={(event) => set({ fromMonth: event.target.value })}>
            {MONTH_NAMES.map((month, index) => (
              <option key={month} value={index + 1}>
                {month}
              </option>
            ))}
          </select>
        </div>
      </td>
      <td data-label="To">
        <div className="row-tools">
          <input className="input" aria-label="Last day" inputMode="numeric" size={2} autoComplete="off" value={value.toDay} onChange={(event) => set({ toDay: event.target.value })} />
          <select className="select" aria-label="Last month" value={value.toMonth} onChange={(event) => set({ toMonth: event.target.value })}>
            {MONTH_NAMES.map((month, index) => (
              <option key={month} value={index + 1}>
                {month}
              </option>
            ))}
          </select>
        </div>
      </td>
      <td data-label="Margin">
        <input
          className="input"
          aria-label="Profit margin, percent. Blank uses the saved margin."
          inputMode="numeric"
          size={4}
          autoComplete="off"
          placeholder={`${margin} (saved)`}
          value={value.margin}
          onChange={(event) => set({ margin: event.target.value })}
        />
      </td>
    </>
  );

  return (
    <div className="stack">
      <Alert tone="info" title="Seasons and the profit margin">
        A quote with a travel date uses the margin of the season the date falls in. A season with no margin of its own, a date in no season, and a quote with no date use the saved margin, {margin} percent. A margin typed on the Quote screen is used before both. A season can run across the new year, and two seasons cannot share a day. 29 February is not a season day.
      </Alert>

      {notice ? <Alert tone={notice.tone} title={notice.text} role={notice.tone === "danger" ? "alert" : "status"} /> : null}

      {plans.length === 0 ? (
        <EmptyState icon="clock" title="No seasons yet">
          Add one below. With no season, every quote uses the saved margin.
        </EmptyState>
      ) : (
        <Table label="Seasons">
          <thead>
            <tr>
              <th scope="col">Season</th>
              <th scope="col">From</th>
              <th scope="col">To</th>
              <th scope="col">Margin, percent</th>
              <th scope="col" className="r">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {plans.map((plan) => {
              const value = draft(plan);
              return (
                <tr key={plan.id}>
                  {fields(value, (values) => change(plan, values), `season-${plan.id}`)}
                  <td data-label="Actions" className="day-tools">
                    <div className="row-tools">
                      {deleting === plan.id ? (
                        <div className="alert a-danger" role="alertdialog" aria-label={`Delete the season ${plan.name}?`}>
                          <div className="confirm-row">
                            <b>Delete {plan.name}? This cannot be undone.</b>
                            <Button variant="danger" size="sm" busy={pending} disabled={pending} onClick={() => send("season_plan_delete", { id: String(plan.id) }, "Deleting season", () => setDeleting(null))}>
                              Delete season
                            </Button>
                            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setDeleting(null)}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={pending}
                            onClick={() =>
                              send("season_plan_save", { id: String(plan.id), ...value }, "Saving season", () =>
                                setDrafts((current) => {
                                  const next = { ...current };
                                  delete next[plan.id];
                                  return next;
                                }),
                              )
                            }
                          >
                            Save<span className="sr-only"> {plan.name}</span>
                          </Button>
                          <Button size="sm" variant="ghost" icon="trash" disabled={pending} onClick={() => { setNotice(null); setDeleting(plan.id); }}>
                            Delete<span className="sr-only"> {plan.name}</span>
                          </Button>
                        </>
                      )}
                    </div>
                    {savedBy[plan.id] ? <small className="cell-sub">{savedBy[plan.id]}</small> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}

      <Table label="Add a season">
        <thead>
          <tr>
            <th scope="col">New season</th>
            <th scope="col">From</th>
            <th scope="col">To</th>
            <th scope="col">Margin, percent</th>
            <th scope="col" className="r">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            {fields(added, (values) => setAdded((current) => ({ ...current, ...values })), "season-new")}
            <td data-label="Actions" className="day-tools">
              <Button size="sm" variant="primary" icon="plus" disabled={pending} onClick={() => send("season_plan_add", { ...added }, "Adding season", () => setAdded(EMPTY))}>
                Add season
              </Button>
            </td>
          </tr>
        </tbody>
      </Table>
    </div>
  );
}
