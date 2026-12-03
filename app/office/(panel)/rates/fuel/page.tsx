import { loadRateDesk, ratePlaces, roadCities } from "@/components/office/rates/load-rates";
import { FuelPanel } from "@/components/office/rates/FuelPanel";

// T-74 (BR-141, BR-150): the vehicles' fuel and the routes' kilometers. Owner and Manager only, read through
// GET /api/office/rates. The fuel prices are on the Pricing rules tab.
export default async function RatesFuelPage() {
  const desk = await loadRateDesk();
  return (
    <FuelPanel
      vehicles={desk.vehicleFuel}
      routes={desk.routeKm}
      places={ratePlaces(desk)}
      cities={roadCities(desk)}
      petrol={desk.rules?.petrolPerLiter ?? null}
      diesel={desk.rules?.dieselPerLiter ?? null}
    />
  );
}
