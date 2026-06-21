/**
 * Synthetic-incident overlay (demo only, mock mode).
 *
 * Lets the UI inject a temporary abnormal pattern that flows through the SAME
 * data path the watcher reads — so an injected spike produces a REAL anomaly
 * alert AND is visibly drawn on the charts, instead of faking the alert state.
 *
 * Kept in a globalThis singleton so the API route (which registers incidents)
 * and getMetric/getDisks (which apply them) share one store across module
 * instances. Incidents auto-expire.
 */

import type { MetricSeries } from "./types";
import type { DiskInfo } from "./types";

export type IncidentKind = "cpu-spike" | "ram-leak" | "load-storm" | "net-flood" | "io-storm" | "disk-fill";

interface Incident {
  kind: IncidentKind;
  /** ms epoch when it expires. */
  until: number;
  /** Multiplicative/additive strength (0..1+). */
  magnitude: number;
}

interface Store {
  incidents: Map<IncidentKind, Incident>;
}

const KEY = Symbol.for("violet.incident.store");
type Holder = { [KEY]?: Store };

function store(): Store {
  const g = globalThis as Holder;
  if (!g[KEY]) g[KEY] = { incidents: new Map() };
  return g[KEY]!;
}

const DEFAULTS: Record<IncidentKind, { durationSec: number; magnitude: number }> = {
  "cpu-spike": { durationSec: 90, magnitude: 1 },
  "ram-leak": { durationSec: 120, magnitude: 1 },
  "load-storm": { durationSec: 90, magnitude: 1 },
  "net-flood": { durationSec: 60, magnitude: 1 },
  "io-storm": { durationSec: 60, magnitude: 1 },
  "disk-fill": { durationSec: 120, magnitude: 1 },
};

export function registerIncident(kind: IncidentKind, nowMs: number, durationSec?: number): void {
  const d = DEFAULTS[kind];
  store().incidents.set(kind, {
    kind,
    until: nowMs + (durationSec ?? d.durationSec) * 1000,
    magnitude: d.magnitude,
  });
}

export function clearIncidents(): void {
  store().incidents.clear();
}

export function activeIncidents(nowMs: number): IncidentKind[] {
  const s = store();
  for (const [k, inc] of s.incidents) if (inc.until <= nowMs) s.incidents.delete(k);
  return [...s.incidents.keys()];
}

function has(kind: IncidentKind, nowMs: number): boolean {
  const inc = store().incidents.get(kind);
  if (!inc) return false;
  if (inc.until <= nowMs) {
    store().incidents.delete(kind);
    return false;
  }
  return true;
}

/** Map a chart id → the incident that perturbs it, and how. */
export function applyIncidentToSeries(series: MetricSeries): MetricSeries {
  const now = Date.now();
  const chart = series.chart;

  // chart → (incidentKind, perturb fn on a dimension value)
  if (chart === "system.cpu" && has("cpu-spike", now)) {
    return bump(series, ["user", "system"], (v) => v + 55);
  }
  if (chart === "system.ram" && has("ram-leak", now)) {
    return bump(series, ["used"], (v) => v + 5200);
  }
  if (chart === "system.load" && has("load-storm", now)) {
    return bump(series, ["load1", "load5"], (v) => v + 6);
  }
  if (chart === "system.net" && has("net-flood", now)) {
    return bump(series, ["received"], (v) => v + 28000);
  }
  if (chart === "system.io" && has("io-storm", now)) {
    return bump(series, ["in", "out"], (v) => (v < 0 ? v - 9000 : v + 9000));
  }
  return series;
}

export function applyIncidentToDisks(disks: DiskInfo[]): DiskInfo[] {
  const now = Date.now();
  if (!has("disk-fill", now)) return disks;
  // Push the busiest mount toward full to exercise the disk threshold/ttf path.
  return disks.map((d, i) =>
    i === 0 ? { ...d, usedBytes: Math.min(d.totalBytes, Math.round(d.totalBytes * 0.95)) } : d,
  );
}

/** Apply `fn` to the named dimensions across every point and the latest map. */
function bump(series: MetricSeries, dims: string[], fn: (v: number) => number): MetricSeries {
  const points = series.points.map((p) => {
    const np = { ...p };
    for (const d of dims) if (typeof np[d] === "number") np[d] = fn(np[d]);
    return np;
  });
  const latest = { ...series.latest };
  for (const d of dims) if (typeof latest[d] === "number") latest[d] = fn(latest[d]);
  return { ...series, points, latest };
}
