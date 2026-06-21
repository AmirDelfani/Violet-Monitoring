/**
 * Defines the five scalar signals the watcher tracks and how to derive each
 * from the data layer. Shared identity so the watcher and the /alerts UI agree.
 *
 * Server-only: pulls from getMetric/getNodeInfo. One short metric window per
 * tick keeps each read cheap.
 */

import "server-only";
import { getMetric, getNodeInfo } from "../agent/server";
import { METRICS } from "../metrics";
import { sumDims } from "../format";
import type { SignalId } from "./types";

export interface SignalSample {
  signal: SignalId;
  /** The reduced scalar value used for anomaly detection. */
  value: number;
  /** Human label + unit for messages. */
  label: string;
  unit: string;
}

export const SIGNAL_LABELS: Record<SignalId, string> = {
  cpu: "CPU",
  ram: "Memory",
  load: "Load",
  net: "Network",
  io: "Disk I/O",
};

/**
 * Read all five signals for the current instant. Uses a tiny 3-point/last-30s
 * window so a transient is captured but the read stays cheap. Returns null on
 * failure so the caller can mark the node stale and skip the tick.
 */
export async function sampleSignals(cores: number): Promise<SignalSample[] | null> {
  try {
    const [cpu, ram, load, net, io] = await Promise.all([
      getMetric(METRICS.cpu.chart, -30, 3),
      getMetric(METRICS.ram.chart, -30, 3),
      getMetric(METRICS.load.chart, -30, 3),
      getMetric(METRICS.net.chart, -30, 3),
      getMetric(METRICS.io.chart, -30, 3),
    ]);

    const cpuBusy = Math.min(100, sumDims(cpu.latest, METRICS.cpu.dimensions.map((d) => d.id)));

    // Memory as a percentage: derive the total from used + free + cached + buffers.
    const used = ram.latest.used ?? 0;
    const free = ram.latest.free ?? 0;
    const cached = ram.latest.cached ?? 0;
    const buffers = ram.latest.buffers ?? 0;
    const totalMiB = used + free + cached + buffers || 1;
    const ramPct = (used / totalMiB) * 100;

    const load1 = load.latest.load1 ?? 0;
    const loadPerCore = cores > 0 ? load1 / cores : load1;

    const netTotal = Math.abs(net.latest.received ?? 0) + Math.abs(net.latest.sent ?? 0);
    const ioTotal = Math.abs(io.latest.in ?? 0) + Math.abs(io.latest.out ?? 0);

    return [
      { signal: "cpu", value: round(cpuBusy), label: "CPU", unit: "%" },
      { signal: "ram", value: round(ramPct), label: "Memory", unit: "%" },
      { signal: "load", value: round(loadPerCore, 3), label: "Load", unit: "/core" },
      { signal: "net", value: round(netTotal), label: "Network", unit: "kbps" },
      { signal: "io", value: round(ioTotal), label: "Disk I/O", unit: "KiB/s" },
    ];
  } catch {
    return null;
  }
}

export async function readCores(): Promise<number> {
  try {
    const info = await getNodeInfo();
    return info.cores || 1;
  } catch {
    return 1;
  }
}

function round(n: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
