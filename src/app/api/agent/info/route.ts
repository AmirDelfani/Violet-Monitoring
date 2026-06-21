import { NextResponse } from "next/server";
import { getNodeInfo } from "@/lib/agent/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const info = await getNodeInfo();
    return NextResponse.json(info, {
      headers: { "cache-control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      { error: "agent_unreachable", message: (err as Error).message },
      { status: 502 },
    );
  }
}
