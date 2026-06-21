import { NextResponse } from "next/server";
import { getProjects } from "@/lib/agent/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const projects = await getProjects();
    return NextResponse.json(projects, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { error: "agent_unreachable", message: (err as Error).message },
      { status: 502 },
    );
  }
}
