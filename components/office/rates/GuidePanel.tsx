"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { GuideRateDesk } from "@/components/office/rates/types";
import { Alert } from "@/components/office/ui/Alert";
import { Button } from "@/components/office/ui/Button";
import { Table } from "@/components/office/ui/Table";
import { postOfficeForm } from "@/lib/http/office-client";

type Notice = { tone: "success" | "danger"; text: string } | null;

function rupees(value: number | null) {
  return value === null ? "not set" : `Rs ${value.toLocaleString("en-US")}`;
}

// T-75 (BR-142, BR-150): the Guide prices tab. Every rate place is listed, with its own price for a day or a
// blank, which uses the guide per day of the pricing rules. Every save goes to POST /api/office/rates, which
// checks the rates permission and the amount again. A blank save clears the place's price.
export function GuidePanel({ places, prices, ruleGuide }: { places: string[]; prices: GuideRateDesk[]; ruleGuide: number | null }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, start] = useTransition();

  const stored = (place: string) => prices.find((row) => row.place === place)?.perDay;
  const draft = (place: string) => drafts[place] ?? (stored(place) === undefined ? "" : String(stored(place)));

  const save = (place: string) => {
    setNotice(null);
    const form = new FormData();
    form.set("kind", "guide_rate_save");
    form.set("place", place);
    form.set("perDay", draft(place));
    start(async () => {
      const result = await postOfficeForm("/api/office/rates", form, "Saving guide price");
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
      <Alert tone="info" title="Guide prices">
        A quote with a guide adds the guide price for each day of the trip. A place with a price here uses it. A place with no price here uses the Tour guide per day of {rupees(ruleGuide)} on the <Link href="/office/rates/rules">Pricing rules</Link> tab. Clear a price and save to go back to the pricing rule.
      </Alert>

      {notice ? <Alert tone={notice.tone} title={notice.text} role={notice.tone === "danger" ? "alert" : "status"} /> : null}

      <Table label="Guide prices">
        <thead>
          <tr>
            <th scope="col">Place</th>
            <th scope="col">Guide price, a day</th>
            <th scope="col">Used on quotes</th>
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
                <td data-label="Guide price, a day">
                  <input className="input" aria-label={`Guide price a day, ${place}`} inputMode="numeric" size={8} autoComplete="off" placeholder="Pricing rule" value={value} onChange={(event) => setDrafts((current) => ({ ...current, [place]: event.target.value }))} />
                </td>
                <td data-label="Used on quotes">{own === undefined ? `${rupees(ruleGuide)} (pricing rule)` : `${rupees(own)} (own price)`}</td>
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
