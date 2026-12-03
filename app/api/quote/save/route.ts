import { guestAddress, saveGuestQuote } from "@/lib/guest-quotes";
import { readQuoteRequest } from "@/lib/quote-request";

// T-77 (BR-145): POST /api/quote/save. Anyone, no session: a signed-in person gets the same guest save, so the
// office never sends a margin or an edit here. It prices the guest's quote again on the server, saves it, and
// returns its code and one total, within the limits in BR-145. Over a limit it returns 429.
export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    const read = (await request.json()) as unknown;
    if (!read || typeof read !== "object" || Array.isArray(read)) throw new Error("not an object");
    body = read as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "The quote could not be read." }, { status: 400 });
  }
  const read = readQuoteRequest(body, { signedIn: false, rateEditor: false });
  if (!read.ok) return Response.json(read, { status: 400 });
  const saved = await saveGuestQuote(read.input, guestAddress(request));
  if (!saved.ok) return Response.json({ ok: false, error: saved.error }, { status: saved.limited ? 429 : 400 });
  return Response.json({ ok: true, code: saved.code, total: saved.total });
}
