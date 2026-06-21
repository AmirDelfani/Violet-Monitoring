/**
 * Optional atomic snapshot of active alerts + baselines to disk, so a restart
 * mid-incident doesn't re-page or lose learned baselines. Disabled unless
 * VIOLET_STATE_DIR is set.
 *
 * Write policy (SSD-friendly): at most once per FLUSH_THROTTLE_MS, except a new
 * firing alert forces an immediate flush. tmp-write + rename = atomic on POSIX.
 * Any I/O failure degrades silently to memory-only.
 *
 * Server-only.
 */

import "server-only";
import { STATE_DIR } from "./config";
import type { ActiveAlert, BaselineState } from "./types";

const FILE = "watch-state.json";
const FLUSH_THROTTLE_MS = 60_000;

export interface PersistedState {
  version: 1;
  savedAt: number;
  baselines: BaselineState[];
  active: ActiveAlert[];
}

let lastFlush = 0;
let dirty = false;

export function isEnabled(): boolean {
  return !!STATE_DIR;
}

export async function load(): Promise<PersistedState | null> {
  if (!STATE_DIR) return null;
  try {
    const { join } = await import("node:path");
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(join(STATE_DIR, FILE), "utf8");
    const parsed = JSON.parse(raw) as PersistedState;
    if (parsed.version !== 1) return null;
    return parsed;
  } catch {
    return null; // missing/corrupt → start fresh
  }
}

export function markDirty(): void {
  dirty = true;
}

/**
 * Flush if dirty and either throttle elapsed or `force` (new firing alert).
 * Returns true if a write happened.
 */
export async function maybeFlush(
  state: () => PersistedState,
  now: number,
  force = false,
): Promise<boolean> {
  if (!STATE_DIR) return false;
  if (!dirty && !force) return false;
  if (!force && now - lastFlush < FLUSH_THROTTLE_MS) return false;

  try {
    const { join } = await import("node:path");
    const { mkdir, writeFile, rename } = await import("node:fs/promises");
    await mkdir(STATE_DIR, { recursive: true });
    const tmp = join(STATE_DIR, `.${FILE}.${process.pid}.tmp`);
    const dest = join(STATE_DIR, FILE);
    await writeFile(tmp, JSON.stringify(state()), "utf8");
    await rename(tmp, dest);
    lastFlush = now;
    dirty = false;
    return true;
  } catch {
    return false; // degrade to memory-only
  }
}
