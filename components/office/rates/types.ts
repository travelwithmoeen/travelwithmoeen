import type { SeasonPlan } from "@/lib/seasons";

// The rate rows as GET /api/office/rates returns them.
export type Hotel = {
  id: number;
  place: string;
  startCity: string;
  grade: string;
  twin: number;
  triple: number;
  hotelName: string;
  offered: boolean;
};
export type Vehicle = {
  id: number;
  place: string;
  startCity: string;
  mode: string;
  vehicle: string;
  rent: number;
  fuel: number;
  toll: number;
  seats: number;
  live: boolean;
};
export type Air = {
  islamabadTicket: number;
  welcomePack: number;
  entry: number;
  infantExtra: number;
  sticker: number;
};
export type StartCity = {
  id: number;
  name: string;
  road: boolean;
  air: boolean;
  airExtra: number;
  longRouteAfterDays: number | null;
  longRoutePerVehicleDay: number;
  sortOrder: number;
};
export type Jeep = { id: number; place: string; mode: string; label: string; amount: number; live: boolean };

export type PricingRules = {
  guidePerDay: number;
  breakfastPerPerson: number;
  childFarePercent: number;
  lapInfantFare: number;
  seatInfantFare: number;
  peoplePerRoom: number;
  // T-70 (BR-133): a day over this many hours shows Long day.
  comfortHours: number;
};
export type MealRate = { id: number; grade: string; dinner: number; lunch: number };

export type RateDeskView = {
  hotels: Hotel[];
  vehicles: Vehicle[];
  air: Air | null;
  startCities: StartCity[];
  jeeps: Jeep[];
  seasonPercent: number;
  seasonPlans: SeasonPlan[];
  rules: PricingRules | null;
  meals: MealRate[];
};
