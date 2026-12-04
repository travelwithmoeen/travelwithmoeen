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
export type Jeep = { id: number; place: string; mode: string; label: string; people: number; amount: number; live: boolean };

export type PricingRules = {
  guidePerDay: number;
  breakfastPerPerson: number;
  childFarePercent: number;
  lapInfantFare: number;
  seatInfantFare: number;
  peoplePerRoom: number;
  // T-70 (BR-133): a day over this many hours shows Long day.
  comfortHours: number;
  // T-74 (BR-141): the fuel prices per liter, null for none.
  petrolPerLiter?: number | null;
  dieselPerLiter?: number | null;
};
export type MealRate = { id: number; grade: string; dinner: number; lunch: number };

// T-74 (BR-141): the fuel of a vehicle, stored as vehicleKey makes it, and the kilometers of a route.
export type VehicleFuelDesk = { vehicle: string; fuel: string; kmPerLiter: number };
// T-75 (BR-142): a place's own guide price for each day.
export type GuideRateDesk = { place: string; perDay: number };
export type AirFareDesk = { place: string; fare: number };
export type RouteKmDesk = { place: string; startCity: string; mode: string; outAndBack: number; perMiddleDay: number };

export type RateDeskView = {
  hotels: Hotel[];
  vehicles: Vehicle[];
  air: Air | null;
  startCities: StartCity[];
  jeeps: Jeep[];
  seasonPercent: number;
  seasonPlans: SeasonPlan[];
  // T-74 (BR-141): the Fuel tab.
  vehicleFuel: VehicleFuelDesk[];
  routeKm: RouteKmDesk[];
  // T-75 (BR-142): the Guide prices tab.
  guideRates: GuideRateDesk[];
  // T-72 (BR-137): the places' own adult air fares from Islamabad.
  airFares: AirFareDesk[];
  rules: PricingRules | null;
  meals: MealRate[];
};
