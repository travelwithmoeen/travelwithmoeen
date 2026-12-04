"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const RATE_TABS = [
  { href: "/office/rates", label: "Hotels" },
  { href: "/office/rates/vehicles", label: "Vehicles" },
  { href: "/office/rates/jeeps", label: "Jeep lines" },
  { href: "/office/rates/air", label: "Air extras" },
  { href: "/office/rates/air-fares", label: "Air fares" },
  { href: "/office/rates/start-cities", label: "Start cities" },
  { href: "/office/rates/margin", label: "Profit margin" },
  { href: "/office/rates/seasons", label: "Seasons" },
  { href: "/office/rates/rules", label: "Pricing rules" },
  { href: "/office/rates/fuel", label: "Fuel" },
  { href: "/office/rates/guide", label: "Guide prices" },
  { href: "/office/rates/day-plans", label: "Day plans" },
  { href: "/office/rates/package-options", label: "Package options" },
  { href: "/office/rates/package-sections", label: "Fixed sections" },
  { href: "/office/rates/quote", label: "Quote" },
  { href: "/office/rates/quotes", label: "Quotes" },
];

export function RatesTabs() {
  const pathname = usePathname();
  return (
    <nav className="tabs" aria-label="Rates">
      {RATE_TABS.map((tab) => (
        <Link className="tab" href={tab.href} key={tab.href} aria-current={pathname === tab.href || (tab.href === "/office/rates/quotes" && pathname.startsWith("/office/rates/quotes/")) ? "page" : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
