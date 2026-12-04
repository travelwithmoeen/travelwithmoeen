import { loadRateDesk, ratePlaces } from "@/components/office/rates/load-rates";
import { JeepLineDrawer } from "@/components/office/rates/RateDrawers";
import { RateTable } from "@/components/office/rates/RateTable";
import { savedByCells } from "@/components/office/activity";
import { requestTime } from "@/components/office/format";
import { getOfficeSession, getSavedBy } from "@/lib/http/office-session";

// T-72 (BR-136): the Owner and the Manager add a jeep line. Only the Owner sees Delete, and the server refuses
// anyone else.
export default async function RatesJeepsPage() {
  const [desk, savedBy, user] = await Promise.all([loadRateDesk(), getSavedBy("jeep_line"), getOfficeSession()]);
  return (
    <>
      <JeepLineDrawer places={ratePlaces(desk)} />
      <RateTable
        kind="jeep"
        noun="jeep lines"
        searchLabel="Search jeep line or place"
        columns={[
          { key: "label", label: "Jeep line", type: "text" },
          { key: "place", label: "Place", type: "text" },
          { key: "mode", label: "Mode", type: "text" },
          { key: "people", label: "People for each jeep", type: "text" },
          { key: "amount", label: "Amount", type: "money" },
          { key: "live", label: "On", type: "switch" },
        ]}
        rows={desk.jeeps.map((row) => ({ id: row.id, values: { label: row.label, place: row.place, mode: row.mode, people: row.people, amount: row.amount, live: row.live } }))}
        savedBy={savedByCells(savedBy, requestTime())}
        nameKeys={["label", "place"]}
        deleteKind={user?.isOwner ? "jeep_delete" : undefined}
      />
    </>
  );
}
