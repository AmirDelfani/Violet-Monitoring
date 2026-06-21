import { NextResponse } from "next/server";
import { USE_MOCK } from "@/lib/agent/config";
import { registerIncident, clearIncidents, type IncidentKind } from "@/lib/agent/incident";

export const dynamic = "force-dynamic";

const KINDS: IncidentKind[] = ["cpu-spike", "ram-leak", "load-storm", "net-flood", "io-storm", "disk-fill"];

// POST { kind: IncidentKind | "clear" } → inject/clear a synthetic incident.
// Demo-only: 403 in live mode (real metrics must not be tampered with).
export async function POST(req: Request) {
  if (!USE_MOCK) {
    return NextResponse.json(
      { error: "demo_disabled", message: "Incident simulation is only available in mock mode." },
      { status: 403 },
    );
  }

  let kind: string | undefined;
  try {
    const body = await req.json();
    kind = body?.kind;
  } catch {
    /* ignore */
  }

  if (kind === "clear") {
    clearIncidents();
    return NextResponse.json({ ok: true, cleared: true });
  }
  if (!KINDS.includes(kind as IncidentKind)) {
    return NextResponse.json({ error: "bad_kind", kinds: KINDS }, { status: 400 });
  }

  registerIncident(kind as IncidentKind, Date.now());
  return NextResponse.json({ ok: true, kind });
}
