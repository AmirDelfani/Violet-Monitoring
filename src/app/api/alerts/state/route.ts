import { NextResponse } from "next/server";
import { getWatcher, emptySnapshot } from "@/lib/watch/runtime";

export const dynamic = "force-dynamic";

export async function GET() {
  const w = getWatcher();
  const snapshot = w ? w.snapshot() : emptySnapshot();
  return NextResponse.json(snapshot, { headers: { "cache-control": "no-store" } });
}
