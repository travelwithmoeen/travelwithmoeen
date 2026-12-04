import { loadRateDesk, ratePlaces } from "@/components/office/rates/load-rates";
import { AirFaresPanel } from "@/components/office/rates/AirFaresPanel";

// T-72 (BR-137, BR-138): each rate place's own adult air fare from Islamabad. Owner and Manager only, read
// through GET /api/office/rates. A place with no fare here uses the Islamabad ticket on the Air extras tab.
export default async function RatesAirFaresPage() {
  const desk = await loadRateDesk();
  return <AirFaresPanel places={ratePlaces(desk)} fares={desk.airFares} islamabadTicket={desk.air?.islamabadTicket ?? null} />;
}
