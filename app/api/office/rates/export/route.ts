import { requireUser } from "@/lib/auth/session";
import { exportRatesAs } from "@/lib/office/rates-export";

// T-79 (BR-149, BR-150): the live prices as an Excel file. Owner and Manager only. One activity row each time.
export async function GET() {
  let actor;
  try {
    actor = await requireUser();
  } catch {
    return Response.json({ ok: false, error: "Sign in again." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const result = await exportRatesAs(actor);
  if (!result.ok) {
    return Response.json({ ok: false, error: result.error }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  return new Response(new Uint8Array(result.file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${result.fileName}"`,
      "Content-Length": String(result.file.length),
      "Cache-Control": "no-store",
    },
  });
}
