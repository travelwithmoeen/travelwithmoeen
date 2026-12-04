import { count, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { quotes } from "@/lib/db/schema";
import { can } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session";
import { partyText } from "@/lib/office/quote-package";
import { readQuoteCode } from "@/lib/quote-code";

// T-77 (BR-146, BR-150): the Quotes list under Rates and quotes. Owner and Manager only, which is the rates
// permission. It lists office and guest quotes, newest first, 50 to a page, with a filter for office quotes, guest
// quotes, or both. A code typed in the search is read in upper case, with or without "TWM-", and opens that quote.
export const QUOTE_LIST_PAGE = 50;
export const QUOTE_SOURCES = ["all", "office", "guest"] as const;
export type QuoteSource = (typeof QUOTE_SOURCES)[number];

function readSource(value: string | null): QuoteSource {
  return value === "office" || value === "guest" ? value : "all";
}

export async function loadQuoteListAs(actor: SessionUser, params: { q: string | null; source: string | null; page: string | null }) {
  if (!can(actor, "rates.edit")) return { ok: false as const, error: "You cannot read the quotes.", status: 403 as const };
  const source = readSource(params.source);
  const search = (params.q ?? "").trim();
  // A code that is a real code and is found opens that quote. Anything else searched is shown as not found.
  let opened: number | null = null;
  if (search) {
    const code = readQuoteCode(search);
    if (code) {
      const [row] = await db.select({ id: quotes.id }).from(quotes).where(eq(quotes.code, code)).limit(1);
      opened = row?.id ?? null;
    }
  }
  const where = source === "all" ? undefined : eq(quotes.source, source);
  const [{ total }] = await db.select({ total: count() }).from(quotes).where(where);
  const pages = Math.max(1, Math.ceil(total / QUOTE_LIST_PAGE));
  const asked = /^\d{1,6}$/.test((params.page ?? "").trim()) ? Number(params.page) : 1;
  const page = Math.min(Math.max(asked, 1), pages);
  const rows = await db
    .select({
      id: quotes.id,
      code: quotes.code,
      createdAt: quotes.createdAt,
      source: quotes.source,
      place: quotes.place,
      adults: quotes.adults,
      children: quotes.children,
      lapInfants: quotes.lapInfants,
      seatInfants: quotes.seatInfants,
      total: quotes.total,
    })
    .from(quotes)
    .where(where)
    .orderBy(desc(quotes.createdAt), desc(quotes.id))
    .limit(QUOTE_LIST_PAGE)
    .offset((page - 1) * QUOTE_LIST_PAGE);
  return {
    ok: true as const,
    quotes: rows.map((row) => ({
      id: row.id,
      code: row.code,
      createdAt: row.createdAt.toISOString(),
      source: row.source === "guest" ? ("guest" as const) : ("office" as const),
      place: row.place,
      party: partyText(row),
      total: row.total,
    })),
    page,
    pages,
    total,
    source,
    search,
    opened,
  };
}
