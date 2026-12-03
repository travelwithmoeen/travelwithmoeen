import { redirect } from "next/navigation";
import { QuotesList } from "@/components/office/rates/QuotesList";
import { getOfficeSession } from "@/lib/http/office-session";
import { getQuoteList } from "@/lib/http/site-content";

// T-77 (BR-146, BR-150): the Quotes list. Owner and Manager only, read through GET /api/office/quotes. A code
// typed in the search opens that quote.
export default async function RatesQuotesPage({ searchParams }: { searchParams: Promise<{ q?: string; source?: string; page?: string }> }) {
  const user = await getOfficeSession();
  if (!user?.canEditRates) redirect("/office");
  const query = await searchParams;
  const desk = await getQuoteList({ q: typeof query.q === "string" ? query.q : undefined, source: typeof query.source === "string" ? query.source : undefined, page: typeof query.page === "string" ? query.page : undefined });
  if (!desk) redirect("/office");
  if (desk.opened !== null) redirect(`/office/rates/quotes/${desk.opened}`);
  return <QuotesList desk={desk} />;
}
