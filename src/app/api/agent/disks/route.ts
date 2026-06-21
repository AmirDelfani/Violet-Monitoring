import { NextResponse } from "next/server";
import { getDisks } from "@/lib/agent/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const disks = await getDisks();
    return NextResponse.json(disks, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { error: "agent_unreachable", message: (err as Error).message },
      { status: 502 },
    );
  }
}
