import { NextResponse } from "next/server";
import { readSmart } from "@/lib/watch/smart";

export const dynamic = "force-dynamic";

// SMART disk health. Empty array off Linux / without smartctl (graceful).
export async function GET() {
  try {
    const drives = await readSmart();
    return NextResponse.json(drives, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json([], { headers: { "cache-control": "no-store" } });
  }
}
