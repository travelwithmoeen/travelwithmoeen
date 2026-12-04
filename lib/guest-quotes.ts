import { createHmac } from "crypto";
import { count, eq, gt, and } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { guestQuoteSaves, quotes } from "@/lib/db/schema";
import { entryTicketsForQuote } from "@/lib/entry-tickets";
import { buildQuote, type QuoteInput } from "@/lib/quote";
import { storeQuote } from "@/lib/quote-store";
import { loadCatalog } from "@/lib/rates";

// T-77 (BR-145, design section 20): a guest's quote, saved with a code from the package builder. It is priced
// again here with buildQuote from the guest's choices, which readQuoteRequest read with a guest's access: no margin,
// no night or day edit, no lunch, and no tickets-off. A price in the request is never read. It stores source
// guest, writes no activity row (no office user made it), and returns the code and one total, never the lines or
// the profit.
export const GUEST_SAVE_HOUR_LIMIT = 20;
export const GUEST_SAVE_DAY_LIMIT = 500;
export const GUEST_SAVE_LIMIT_MESSAGE = "Too many quotes from this connection. Try again in an hour.";
// The save takes this lock first, so the count and the insert of two saves at the same moment run one after the
// other, and neither gets past a limit the other just reached.
const GUEST_SAVE_LOCK = 7702;
const CLEANUP_ROWS = 100;
const OLD_QUOTE_DAYS = 180;

export type GuestSave = { ok: true; code: string; total: number } | { ok: false; error: string; limited: boolean };

// The address is the first x-forwarded-for value, which Vercel sets. A request without one counts in one shared
// bucket.
export function guestAddress(request: Request) {
  const first = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || "none";
}

// A keyed one-way hash of the address (HMAC-SHA256, keyed with SESSION_SECRET). The address itself is never kept.
export function hashAddress(address: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set.");
  return createHmac("sha256", secret).update(address).digest("hex");
}

export async function saveGuestQuote(input: QuoteInput, address: string): Promise<GuestSave> {
  const catalog = await loadCatalog();
  // T-76 (BR-143): the entry tickets of the stops on the trip's days, the same as saveQuoteAs passes.
  input.entryTickets = await entryTicketsForQuote(input);
  const quote = buildQuote(input, catalog);
  if (!quote.ok) return { ok: false, error: quote.error, limited: false };
  const addressHash = hashAddress(address);
  const saved = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${GUEST_SAVE_LOCK})`);
    // Count rows older than a day, and guest quotes older than 180 days with no package and no flight details, go
    // first, at most 100 of each.
    await tx.execute(sql`delete from guest_quote_saves where ctid in (select ctid from guest_quote_saves where saved_at < now() - interval '1 day' limit ${CLEANUP_ROWS})`);
    await tx.execute(
      sql`delete from quotes where id in (select q.id from quotes q where q.source = 'guest' and q.created_at < now() - ${`${OLD_QUOTE_DAYS} days`}::interval and q.flights = '' and not exists (select 1 from quote_packages p where p.quote_id = q.id) limit ${CLEANUP_ROWS})`,
    );
    const [hour] = await tx
      .select({ saved: count() })
      .from(guestQuoteSaves)
      .where(and(eq(guestQuoteSaves.addressHash, addressHash), gt(guestQuoteSaves.savedAt, sql`now() - interval '1 hour'`)));
    // The site limit counts guest quotes saved in the last 24 hours.
    const [day] = await tx
      .select({ saved: count() })
      .from(quotes)
      .where(and(eq(quotes.source, "guest"), gt(quotes.createdAt, sql`now() - interval '24 hours'`)));
    if ((hour?.saved ?? 0) >= GUEST_SAVE_HOUR_LIMIT || (day?.saved ?? 0) >= GUEST_SAVE_DAY_LIMIT) return null;
    await tx.insert(guestQuoteSaves).values({ addressHash });
    return storeQuote(tx, { input, quote, source: "guest" });
  });
  if (!saved) return { ok: false, error: GUEST_SAVE_LIMIT_MESSAGE, limited: true };
  return { ok: true, code: saved.code, total: quote.total };
}
