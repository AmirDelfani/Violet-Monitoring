/**
 * SMART disk-health reader. On Linux, shells out to `smartctl --json` per drive
 * and maps reallocated/pending sectors + overall health to warn/crit. Off Linux,
 * without smartctl, or without permission, it is a graceful no-op (empty array).
 *
 * VIOLET_SMART_FAKE=fail returns a synthetic failing drive so the path can be
 * demoed on macOS / in mock mode.
 *
 * Server-only; uses node:child_process behind the watcher's runtime guard.
 */

import "server-only";
import { SMART } from "./config";
import type { SmartDrive } from "./types";

const SPAWN_TIMEOUT_MS = 4000;

export async function readSmart(): Promise<SmartDrive[]> {
  if (SMART.fake === "fail") return [fakeFailingDrive()];
  if (SMART.fake === "ok") return [fakeHealthyDrive()];

  if (process.platform !== "linux") return [];

  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const run = promisify(execFile);

  // Enumerate devices.
  let devices: string[] = [];
  try {
    const { stdout } = await run("smartctl", ["--scan", "--json"], { timeout: SPAWN_TIMEOUT_MS });
    const parsed = JSON.parse(stdout);
    devices = (parsed.devices ?? []).map((d: { name: string }) => d.name).filter(Boolean);
  } catch {
    return []; // smartctl missing / not permitted → no-op
  }

  const out: SmartDrive[] = [];
  for (const dev of devices.slice(0, 12)) {
    try {
      const { stdout } = await run("smartctl", ["--json", "-H", "-A", dev], {
        timeout: SPAWN_TIMEOUT_MS,
      });
      const j = JSON.parse(stdout);
      out.push(parseDrive(dev, j));
    } catch {
      /* skip unreadable device */
    }
  }
  return out;
}

interface SmartJson {
  model_name?: string;
  smart_status?: { passed?: boolean };
  temperature?: { current?: number };
  ata_smart_attributes?: { table?: { id: number; raw?: { value?: number } }[] };
}

function parseDrive(device: string, j: SmartJson): SmartDrive {
  const passed = j.smart_status?.passed !== false;
  const table = j.ata_smart_attributes?.table ?? [];
  const attr = (id: number) => table.find((a) => a.id === id)?.raw?.value ?? 0;
  const reallocated = attr(5); // Reallocated_Sector_Ct
  const pending = attr(197); // Current_Pending_Sector
  const temp = j.temperature?.current;

  let level: SmartDrive["level"] = "ok";
  let message = "Healthy";
  if (!passed) {
    level = "crit";
    message = "SMART overall-health: FAILING";
  } else if (reallocated > 0 || pending > 0) {
    level = "warn";
    message = `${reallocated} reallocated, ${pending} pending sectors`;
  }

  return {
    device,
    model: j.model_name ?? device,
    healthy: passed && reallocated === 0 && pending === 0,
    level,
    reallocatedSectors: reallocated,
    pendingSectors: pending,
    temperatureC: temp,
    message,
  };
}

function fakeFailingDrive(): SmartDrive {
  return {
    device: "/dev/sda",
    model: "VIOLET-DEMO-SSD (synthetic)",
    healthy: false,
    level: "crit",
    reallocatedSectors: 184,
    pendingSectors: 12,
    temperatureC: 47,
    message: "SMART overall-health: FAILING — replace this drive",
  };
}

function fakeHealthyDrive(): SmartDrive {
  return {
    device: "/dev/sda",
    model: "VIOLET-DEMO-SSD (synthetic)",
    healthy: true,
    level: "ok",
    reallocatedSectors: 0,
    pendingSectors: 0,
    temperatureC: 38,
    message: "Healthy",
  };
}
