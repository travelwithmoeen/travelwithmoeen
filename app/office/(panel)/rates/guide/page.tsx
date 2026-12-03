import { loadRateDesk, ratePlaces } from "@/components/office/rates/load-rates";
import { GuidePanel } from "@/components/office/rates/GuidePanel";

// T-75 (BR-142, BR-150): each rate place's own guide price for a day. Owner and Manager only, read through
// GET /api/office/rates. The guide per day on the Pricing rules tab is used for a place with no price here.
export default async function RatesGuidePage() {
  const desk = await loadRateDesk();
  return <GuidePanel places={ratePlaces(desk)} prices={desk.guideRates} ruleGuide={desk.rules?.guidePerDay ?? null} />;
}
