import { NextResponse } from "next/server";
import { channelStatuses } from "@/lib/notify";
import { getMinLevel } from "@/lib/notify/config-store";

export const dynamic = "force-dynamic";

// Returns per-channel configured/health booleans only — never secret values.
export async function GET() {
  return NextResponse.json(
    { minLevel: getMinLevel(), channels: channelStatuses() },
    { headers: { "cache-control": "no-store" } },
  );
}
