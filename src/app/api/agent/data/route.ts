import { NextResponse } from "next/server";
import { getMetric } from "@/lib/agent/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const chart = searchParams.get("chart");
  if (!chart) {
    return NextResponse.json({ error: "missing_chart" }, { status: 400 });
  }

  const after = clampInt(searchParams.get("after"), -60, -86400 * 7, -60);
  const points = clampInt(searchParams.get("points"), 60, 1, 1000);

  try {
    const series = await getMetric(chart, after, points);
    return NextResponse.json(series, {
      headers: { "cache-control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      { error: "agent_unreachable", message: (err as Error).message },
      { status: 502 },
    );
  }
}

function clampInt(
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = raw == null ? fallback : parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, Math.min(min, max)), Math.max(min, max));
}
