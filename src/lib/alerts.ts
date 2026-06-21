/** Threshold evaluation and alert construction (pure, framework-free). */

import { THRESHOLDS, type Threshold } from "./metrics";

export type AlertLevel = "warn" | "crit";

export interface Alert {
  id: string;
  label: string;
  level: AlertLevel;
  valueText: string;
  message: string;
  /** What triggered this alert. Threshold alerts default to "threshold". */
  reason?: "threshold" | "anomaly" | "ttf" | "smart";
}

export interface AlertInputs {
  cpuBusy?: number; // %
  ramPct?: number; // %
  diskPct?: number; // worst mount, %
  diskMount?: string;
  loadPerCore?: number; // load1 / cores
}

export function levelFor(value: number | undefined, t: Threshold): AlertLevel | null {
  if (value == null || !Number.isFinite(value)) return null;
  if (value >= t.crit) return "crit";
  if (value >= t.warn) return "warn";
  return null;
}

export function buildAlerts(input: AlertInputs): Alert[] {
  const out: Alert[] = [];

  const cpu = levelFor(input.cpuBusy, THRESHOLDS.cpu);
  if (cpu) {
    out.push({
      id: "cpu",
      label: "CPU",
      level: cpu,
      valueText: `${input.cpuBusy!.toFixed(0)}%`,
      message: `CPU utilization ${input.cpuBusy!.toFixed(0)}% (≥ ${THRESHOLDS.cpu[cpu]}%)`,
    });
  }

  const ram = levelFor(input.ramPct, THRESHOLDS.ram);
  if (ram) {
    out.push({
      id: "ram",
      label: "Memory",
      level: ram,
      valueText: `${input.ramPct!.toFixed(0)}%`,
      message: `Memory usage ${input.ramPct!.toFixed(0)}% (≥ ${THRESHOLDS.ram[ram]}%)`,
    });
  }

  const disk = levelFor(input.diskPct, THRESHOLDS.disk);
  if (disk) {
    out.push({
      id: "disk",
      label: "Disk",
      level: disk,
      valueText: `${input.diskPct!.toFixed(0)}%`,
      message: `Disk ${input.diskMount ?? ""} ${input.diskPct!.toFixed(0)}% full (≥ ${THRESHOLDS.disk[disk]}%)`.replace(
        /\s+/g,
        " ",
      ),
    });
  }

  const load = levelFor(input.loadPerCore, THRESHOLDS.load);
  if (load) {
    out.push({
      id: "load",
      label: "Load",
      level: load,
      valueText: `${input.loadPerCore!.toFixed(2)}/core`,
      message: `Load ${input.loadPerCore!.toFixed(2)} per core (≥ ${THRESHOLDS.load[load]})`,
    });
  }

  // crit first, then warn
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "crit" ? -1 : 1));
}

/** Minimal shape of a watcher ActiveAlert needed to render in the AlertsBar. */
export interface ActiveAlertLike {
  key: string;
  label: string;
  level: AlertLevel;
  valueText: string;
  message: string;
  reason: "threshold" | "anomaly" | "ttf" | "smart";
}

/** Adapt the server watcher's active alerts to the UI Alert shape. */
export function activeToAlerts(active: ActiveAlertLike[]): Alert[] {
  return active
    .map((a) => ({
      id: a.key,
      label: a.label,
      level: a.level,
      valueText: a.valueText,
      message: a.message,
      reason: a.reason,
    }))
    .sort((a, b) => (a.level === b.level ? 0 : a.level === "crit" ? -1 : 1));
}
