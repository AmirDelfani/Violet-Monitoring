/**
 * Server-only file access for the /files browser.
 *
 * SECURITY: every request is confined to FILES_ROOT. `resolveSafe` resolves the
 * (possibly hostile, `..`-laden) relative path and rejects anything that lands
 * outside the root — so the browser can never read/write arbitrary server
 * paths. The root is configurable (VIOLET_FILES_ROOT); it defaults to a
 * sandbox dir under the project so nothing sensitive is exposed by accident.
 */

import "server-only";
import { resolve, join, sep, basename, dirname } from "node:path";
import { statSync, readdirSync, mkdirSync, existsSync, writeFileSync, realpathSync } from "node:fs";

/** Max upload size (bytes). Guards memory; override with VIOLET_FILES_MAX_MB. */
export const MAX_UPLOAD_BYTES =
  (Number(process.env.VIOLET_FILES_MAX_MB) || 100) * 1024 * 1024;

export const FILES_ROOT = resolve(
  process.env.VIOLET_FILES_ROOT || join(process.cwd(), ".violet-files"),
);

export const FILES_PUBLIC_ROOT = normalizePublicRoot(process.env.VIOLET_FILES_PUBLIC_ROOT || "/");

let seeded = false;
/** Ensure the root exists; seed a welcome note the first time (dev convenience). */
export function ensureRoot(): void {
  if (seeded) return;
  try {
    if (!existsSync(FILES_ROOT)) {
      mkdirSync(FILES_ROOT, { recursive: true });
      writeFileSync(
        join(FILES_ROOT, "welcome.txt"),
        "This is the Violet Monitoring file area.\n" +
          "Set VIOLET_FILES_ROOT to point it at the directory you want to share.\n",
        "utf8",
      );
    }
  } catch {
    /* ignore — listing will surface the error */
  }
  seeded = true;
}

function normalizePublicRoot(root: string): string {
  const cleaned = (root || "/").replace(/\\/g, "/").replace(/\/+$/, "");
  if (!cleaned || cleaned === "/") return "/";
  return `/${cleaned.replace(/^\/+/, "")}`;
}

function cleanClientPath(rel: string): string {
  let cleaned = (rel || "").trim().replace(/\\/g, "/");
  if (
    FILES_PUBLIC_ROOT !== "/" &&
    (cleaned === FILES_PUBLIC_ROOT || cleaned.startsWith(`${FILES_PUBLIC_ROOT}/`))
  ) {
    cleaned = cleaned.slice(FILES_PUBLIC_ROOT.length);
  }
  return cleaned.replace(/^\/+/, "");
}

/** Real (symlink-resolved) path of the root. */
function realRoot(): string {
  try {
    return realpathSync(FILES_ROOT);
  } catch {
    return FILES_ROOT;
  }
}

/** Realpath of the deepest existing ancestor of `abs` (resolves symlinks). */
function realExistingPrefix(abs: string): string {
  let cur = abs;
  for (;;) {
    try {
      return realpathSync(cur);
    } catch {
      const parent = dirname(cur);
      if (parent === cur) return cur; // reached the filesystem root
      cur = parent;
    }
  }
}

/**
 * Resolve a client-supplied relative path against the root, rejecting escapes.
 * Returns the absolute path, or null if it would leave the root.
 *
 * Two layers: (1) lexical — blocks `../` traversal; (2) symlink — the real path
 * of the deepest existing component must still sit within the real root, so a
 * symlink planted inside the root can't be used to read/write/delete outside it.
 */
export function resolveSafe(rel: string): string | null {
  const cleaned = cleanClientPath(rel);
  const abs = resolve(FILES_ROOT, cleaned);
  if (abs !== FILES_ROOT && !abs.startsWith(FILES_ROOT + sep)) return null;
  const root = realRoot();
  const real = realExistingPrefix(abs);
  if (real !== root && !real.startsWith(root + sep)) return null;
  return abs;
}

export interface FileEntry {
  name: string;
  type: "dir" | "file";
  size: number;
  mtime: number;
}

export interface DirListing {
  /** Path relative to root, normalized with forward slashes; "" = root. */
  path: string;
  entries: FileEntry[];
}

export interface DownloadEntry {
  abs: string;
  name: string;
  rel: string;
  type: "dir" | "file";
}

/** Relative (forward-slash) path of an absolute path within the root. */
function relOf(abs: string): string {
  if (abs === FILES_ROOT) return "";
  return abs.slice(FILES_ROOT.length + 1).split(sep).join("/");
}

export function listDir(rel: string): DirListing {
  ensureRoot();
  const abs = resolveSafe(rel);
  if (!abs) throw new Error("path_outside_root");
  const st = statSync(abs);
  if (!st.isDirectory()) throw new Error("not_a_directory");

  const entries: FileEntry[] = [];
  for (const name of readdirSync(abs)) {
    if (name.startsWith(".")) continue; // hide dotfiles
    try {
      const s = statSync(join(abs, name));
      entries.push({
        name,
        type: s.isDirectory() ? "dir" : "file",
        size: s.isDirectory() ? 0 : s.size,
        mtime: s.mtimeMs,
      });
    } catch {
      /* skip unreadable entry */
    }
  }
  entries.sort((a, b) =>
    a.type !== b.type ? (a.type === "dir" ? -1 : 1) : a.name.localeCompare(b.name),
  );
  return { path: relOf(abs), entries };
}

/** Resolve a path that must be an existing regular file (for download). */
export function resolveFile(rel: string): { abs: string; name: string } | null {
  const abs = resolveSafe(rel);
  if (!abs) return null;
  try {
    if (!statSync(abs).isFile()) return null;
  } catch {
    return null;
  }
  return { abs, name: basename(abs) };
}

/** Resolve a path that may be a file or directory (for downloads). */
export function resolveDownloadEntry(rel: string): DownloadEntry | null {
  const abs = resolveSafe(rel);
  if (!abs || abs === FILES_ROOT) return null;
  try {
    const st = statSync(abs);
    if (!st.isFile() && !st.isDirectory()) return null;
    return {
      abs,
      name: basename(abs),
      rel: relOf(abs),
      type: st.isDirectory() ? "dir" : "file",
    };
  } catch {
    return null;
  }
}

/** Resolve a target directory for an upload, creating it if needed. */
export function resolveUploadDir(rel: string): string | null {
  const abs = resolveSafe(rel);
  if (!abs) return null;
  try {
    mkdirSync(abs, { recursive: true });
    if (!statSync(abs).isDirectory()) return null;
  } catch {
    return null;
  }
  return abs;
}

/** A safe destination filename inside `dirAbs` (no traversal, no overwrite-escape). */
export function safeUploadTarget(dirAbs: string, filename: string): string | null {
  const name = basename(filename || "").trim();
  if (!name || name === "." || name === "..") return null;
  const target = join(dirAbs, name);
  // Defense in depth: the joined target must still sit within dirAbs.
  if (dirname(target) !== dirAbs) return null;
  return target;
}

export { relOf };
