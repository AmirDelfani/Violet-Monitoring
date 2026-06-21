import { NextResponse } from "next/server";
import { writeFile } from "node:fs/promises";
import { resolveUploadDir, safeUploadTarget, MAX_UPLOAD_BYTES } from "@/lib/files/store";

export const dynamic = "force-dynamic";

// POST /api/files/upload  (multipart/form-data: path=<rel dir>, file=<File>)
export async function POST(req: Request) {
  // Reject oversized uploads from the Content-Length BEFORE reading the body —
  // req.formData() buffers the whole request into memory, so the per-file check
  // below would come too late to prevent a memory-exhaustion DoS. The slack
  // covers multipart framing overhead. (A reverse proxy should also cap body
  // size — see the Caddyfile.)
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > MAX_UPLOAD_BYTES + 1024 * 1024) {
    return NextResponse.json(
      { error: "too_large", maxBytes: MAX_UPLOAD_BYTES },
      { status: 413 },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "bad_form" }, { status: 400 });
  }

  const rel = String(form.get("path") ?? "");
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "no_file" }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "too_large", maxBytes: MAX_UPLOAD_BYTES },
      { status: 413 },
    );
  }

  const dir = resolveUploadDir(rel);
  if (!dir) return NextResponse.json({ error: "bad_path" }, { status: 403 });

  const target = safeUploadTarget(dir, file.name);
  if (!target) return NextResponse.json({ error: "bad_name" }, { status: 400 });

  try {
    const buf = Buffer.from(await file.arrayBuffer());
    await writeFile(target, buf);
    return NextResponse.json({ ok: true, name: file.name, size: file.size });
  } catch {
    return NextResponse.json({ error: "write_failed" }, { status: 500 });
  }
}
