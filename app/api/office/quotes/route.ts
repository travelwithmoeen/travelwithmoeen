import { requireUser } from "@/lib/auth/session";
import { loadQuoteListAs } from "@/lib/office/quote-list";

// T-77 (BR-146): the Quotes list and the search by code. Owner and Manager only.
export async function GET(request: Request) {
  let actor;
  try {
    actor = await requireUser();
  } catch {
    return Response.json({ ok: false, error: "Sign in again." }, { status: 401 });
  }
  const query = new URL(request.url).searchParams;
  const result = await loadQuoteListAs(actor, { q: query.get("q"), source: query.get("source"), page: query.get("page") });
  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: "status" in result && result.status === 403 ? 403 : 400, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
