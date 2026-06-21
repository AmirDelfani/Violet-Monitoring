import { createReadStream, lstatSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { createGzip } from "node:zlib";
import { resolveDownloadEntry, type DownloadEntry } from "@/lib/files/store";

export const dynamic = "force-dynamic";

const BLOCK = 512;
const ZERO_BLOCK = Buffer.alloc(BLOCK);

// GET /api/files/download?path=<rel>[&path=<rel>...] streams one file directly,
// or a tar.gz archive when multiple entries or directories are selected.
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const rels = params.getAll("path").filter(Boolean);
  const entries = rels.map((rel) => resolveDownloadEntry(rel));

  if (entries.length === 0 || entries.some((entry) => !entry)) {
    return new Response(JSON.stringify({ error: "not_found" }), {
      status: 404,
      headers: { "content-type": "application/json" },
    });
  }

  const resolved = entries as DownloadEntry[];
  if (resolved.length === 1 && resolved[0].type === "file") {
    return streamFile(resolved[0]);
  }

  return streamArchive(resolved);
}

function streamFile(file: DownloadEntry): Response {
  const size = statSync(file.abs).size;
  const nodeStream = createReadStream(file.abs);
  const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;

  return new Response(webStream, {
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(size),
      "content-disposition": contentDisposition(file.name),
      "cache-control": "no-store",
    },
  });
}

function streamArchive(entries: DownloadEntry[]): Response {
  const tarStream = Readable.from(tarEntries(entries));
  const gzip = createGzip();
  tarStream.on("error", (err) => gzip.destroy(err));
  tarStream.pipe(gzip);

  const filename =
    entries.length === 1 ? `${basename(entries[0].name)}.tar.gz` : "violet-files.tar.gz";

  return new Response(Readable.toWeb(gzip) as unknown as ReadableStream, {
    headers: {
      "content-type": "application/gzip",
      "content-disposition": contentDisposition(filename),
      "cache-control": "no-store",
    },
  });
}

async function* tarEntries(entries: DownloadEntry[]): AsyncGenerator<Buffer> {
  for (const entry of entries) {
    yield* tarEntry(entry.abs, entry.rel || entry.name);
  }
  yield ZERO_BLOCK;
  yield ZERO_BLOCK;
}

async function* tarEntry(abs: string, archiveName: string): AsyncGenerator<Buffer> {
  const st = lstatSync(abs);
  if (st.isSymbolicLink()) return;

  const safeName = cleanArchiveName(archiveName);
  if (!safeName) return;

  if (st.isDirectory()) {
    const dirName = safeName.endsWith("/") ? safeName : `${safeName}/`;
    yield tarHeader(dirName, 0, Math.floor(st.mtimeMs / 1000), st.mode, "5");

    for (const child of readdirSync(abs)) {
      if (child.startsWith(".")) continue;
      yield* tarEntry(join(abs, child), `${dirName}${child}`);
    }
    return;
  }

  if (!st.isFile()) return;

  yield tarHeader(safeName, st.size, Math.floor(st.mtimeMs / 1000), st.mode, "0");
  for await (const chunk of createReadStream(abs)) {
    yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
  }
  const remainder = st.size % BLOCK;
  if (remainder > 0) yield Buffer.alloc(BLOCK - remainder);
}

function tarHeader(name: string, size: number, mtime: number, mode: number, type: "0" | "5"): Buffer {
  const split = splitTarName(name);
  if (!split) throw new Error(`tar_path_too_long:${name}`);

  const header = Buffer.alloc(BLOCK);
  header.write(split.name, 0, 100, "utf8");
  writeOctal(header, type === "5" ? 0o755 : mode & 0o777, 100, 8);
  writeOctal(header, 0, 108, 8);
  writeOctal(header, 0, 116, 8);
  writeOctal(header, size, 124, 12);
  writeOctal(header, mtime, 136, 12);
  header.fill(" ", 148, 156);
  header.write(type, 156, 1, "ascii");
  header.write("ustar\0", 257, 6, "ascii");
  header.write("00", 263, 2, "ascii");
  header.write("violet", 265, 32, "ascii");
  header.write("violet", 297, 32, "ascii");
  header.write(split.prefix, 345, 155, "utf8");

  let checksum = 0;
  for (const byte of header) checksum += byte;
  header.write(checksum.toString(8).padStart(6, "0").slice(-6), 148, 6, "ascii");
  header[154] = 0;
  header[155] = 0x20;
  return header;
}

function writeOctal(buf: Buffer, value: number, offset: number, length: number): void {
  const str = Math.max(0, Math.floor(value)).toString(8).padStart(length - 1, "0");
  buf.write(`${str.slice(-(length - 1))}\0`, offset, length, "ascii");
}

function splitTarName(raw: string): { name: string; prefix: string } | null {
  const isDir = raw.endsWith("/");
  const clean = isDir ? raw.slice(0, -1) : raw;
  if (Buffer.byteLength(raw) <= 100) return { name: raw, prefix: "" };

  const parts = clean.split("/");
  for (let i = parts.length - 1; i > 0; i -= 1) {
    const prefix = parts.slice(0, i).join("/");
    const name = `${parts.slice(i).join("/")}${isDir ? "/" : ""}`;
    if (Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(name) <= 100) {
      return { name, prefix };
    }
  }
  return null;
}

function cleanArchiveName(name: string): string | null {
  const clean = name
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");
  return clean || null;
}

function contentDisposition(filename: string): string {
  const asciiName = filename.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encoded}`;
}
