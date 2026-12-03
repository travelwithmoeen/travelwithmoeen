"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { AirFareDesk } from "@/components/office/rates/types";
import { Alert } from "@/components/office/ui/Alert";
import { Button } from "@/components/office/ui/Button";
import { Table } from "@/components/office/ui/Table";
import { postOfficeForm } from "@/lib/http/office-client";

type Notice = { tone: "success" | "danger"; text: string } | null;

function rupees(value: number | null) {
  return value === null ? "not set" : `Rs ${value.toLocaleString("en-US")}`;
}

// T-72 (BR-137, BR-138): the Air fares tab. Every rate place is listed, with its own adult air fare from Islamabad or
// a blank, which uses the Islamabad ticket on the Air extras tab. Every save goes to POST /api/office/rates, which
// checks the rates permission and the amount again. A blank save clears the place's fare.
export function AirFaresPanel({ places, fares, islamabadTicket }: { places: string[]; fares: AirFareDesk[]; islamabadTicket: number | null }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, start] = useTransition();

  const stored = (place: string) => fares.find((row) => row.place === place)?.fare;
  const draft = (place: string) => drafts[place] ?? (stored(place) === undefined ? "" : String(stored(place)));

  const save = (place: string) => {
    setNotice(null);
    const form = new FormData();
    form.set("kind", "air_fare_save");
    form.set("place", place);
    form.set("fare", draft(place));
    start(async () => {
      const result = await postOfficeForm("/api/office/rates", form, "Saving air fare");
      if (!result.ok) {
        setNotice({ tone: "danger", text: result.error });
        return;
      }
      setDrafts((current) => {
        const next = { ...current };
        delete next[place];
        return next;
      });
      setNotice({ tone: "success", text: result.message ?? "Saved." });
      router.refresh();
    });
  };

  return (
    <div className="stack">
      <Alert tone="info" title="Air fares by place">
        An air quote to a place with a fare here uses it as the adult ticket from Islamabad. A place with no fare here uses the Islamabad ticket of {rupees(islamabadTicket)} on the <Link href="/office/rates/air">Air extras</Link> tab. The start city&apos;s air extra and the child and infant fares still apply on top. The package&apos;s flight ticket note shows the same fare. Clear a fare and save to go back to the Islamabad ticket.
      </Alert>

      {notice ? <Alert tone={notice.tone} title={notice.text} role={notice.tone === "danger" ? "alert" : "status"} /> : null}

      <Table label="Air fares">
        <thead>
          <tr>
            <th scope="col">Place</th>
            <th scope="col">Adult air fare from Islamabad</th>
            <th scope="col">Used on air quotes</th>
            <th scope="col" className="r">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {places.map((place) => {
            const value = draft(place);
            const own = stored(place);
            return (
              <tr key={place}>
                <td data-label="Place">{place}</td>
                <td data-label="Adult air fare from Islamabad">
                  <input className="input" aria-label={`Adult air fare from Islamabad, ${place}`} inputMode="numeric" size={8} autoComplete="off" placeholder="Islamabad ticket" value={value} onChange={(event) => setDrafts((current) => ({ ...current, [place]: event.target.value }))} />
                </td>
                <td data-label="Used on air quotes">{own === undefined ? `${rupees(islamabadTicket)} (Islamabad ticket)` : `${rupees(own)} (own fare)`}</td>
                <td data-label="Actions" className="day-tools">
                  <div className="row-tools">
                    <Button size="sm" variant="primary" disabled={pending} onClick={() => save(place)}>
                      Save<span className="sr-only"> {place}</span>
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </div>
  );
}
