import { NextResponse } from "next/server";
import { listDir, FILES_PUBLIC_ROOT, FILES_ROOT } from "@/lib/files/store";

export const dynamic = "force-dynamic";

// GET /api/files/list?path=<rel> → directory listing within the files root.
export async function GET(req: Request) {
  const rel = new URL(req.url).searchParams.get("path") ?? "";
  try {
    const listing = listDir(rel);
    return NextResponse.json(
      { root: FILES_ROOT, publicRoot: FILES_PUBLIC_ROOT, ...listing },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    const msg = (err as Error).message;
    const status = msg === "path_outside_root" ? 403 : 404;
    return NextResponse.json({ error: msg }, { status });
  }
}
