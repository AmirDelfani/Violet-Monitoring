import { NextResponse } from "next/server";
import { rm } from "node:fs/promises";
import { statSync } from "node:fs";
import { resolveSafe, FILES_ROOT } from "@/lib/files/store";

export const dynamic = "force-dynamic";

// POST /api/files/delete { path } → remove a file or (recursively) a directory
// within the root. The root itself can never be deleted.
export async function POST(req: Request) {
  let path: string | undefined;
  try {
    path = (await req.json())?.path;
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  const abs = resolveSafe(path ?? "");
  if (!abs || abs === FILES_ROOT) {
    return NextResponse.json({ error: "bad_path" }, { status: 403 });
  }
  try {
    const dir = statSync(abs).isDirectory();
    await rm(abs, { recursive: dir, force: false });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "delete_failed" }, { status: 500 });
  }
}
