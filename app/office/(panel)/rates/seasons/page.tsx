import { savedByText } from "@/components/office/activity";
import { requestTime } from "@/components/office/format";
import { loadRateDesk } from "@/components/office/rates/load-rates";
import { SeasonsPanel } from "@/components/office/rates/SeasonsPanel";
import { getSavedBy } from "@/lib/http/office-session";

// T-73 (BR-139, BR-150): the season plans. Owner and Manager only, read through GET /api/office/rates.
export default async function RatesSeasonsPage() {
  const desk = await loadRateDesk();
  const saved = await getSavedBy("season_plan", desk.seasonPlans.map((plan) => plan.id));
  const now = requestTime();
  return (
    <SeasonsPanel
      plans={desk.seasonPlans}
      margin={desk.seasonPercent}
      savedBy={Object.fromEntries(desk.seasonPlans.map((plan) => [plan.id, savedByText(saved[String(plan.id)], now)?.text ?? ""]))}
    />
  );
}
