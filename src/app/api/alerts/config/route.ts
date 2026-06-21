import { NextResponse } from "next/server";
import { buildConfigView, applyConfigUpdate } from "@/lib/notify/config-store";
import type { NotifyConfigUpdate } from "@/lib/notify/types";

export const dynamic = "force-dynamic";

// GET → editable channel config (secret values are never returned, only flags).
export async function GET() {
  return NextResponse.json(buildConfigView(), { headers: { "cache-control": "no-store" } });
}

// PUT { minLevel?, ntfy?, telegram?, webhook? } → persist overrides, return the
// refreshed view. Per field: omit = keep, "" = clear (fall back to env).
export async function PUT(req: Request) {
  let body: NotifyConfigUpdate;
  try {
    body = (await req.json()) as NotifyConfigUpdate;
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const view = applyConfigUpdate(body ?? {});
  return NextResponse.json(view, { headers: { "cache-control": "no-store" } });
}
