import { NextResponse } from "next/server";
import { sendTest } from "@/lib/notify";

export const dynamic = "force-dynamic";

// POST { channel?: string } → sends a test alert through one or all channels.
export async function POST(req: Request) {
  let channel: string | undefined;
  try {
    const body = await req.json();
    channel = typeof body?.channel === "string" ? body.channel : undefined;
  } catch {
    /* no body → all channels */
  }
  const results = await sendTest(channel);
  return NextResponse.json({ results }, { headers: { "cache-control": "no-store" } });
}
