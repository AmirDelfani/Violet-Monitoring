/**
 * Dashboard metric catalog and time-range presets.
 * Chart IDs match the Violet agent contexts so the same config drives mock and live.
 */

export interface TimeRange {
  id: string;
  label: string;
  afterSec: number; // negative = relative to now
  points: number;
  refreshMs: number;
}

// refreshMs is tuned to keep load light on small servers (2 vCPU / 4 GB):
// short ranges refresh often enough to feel live, long ranges back off hard.
export const TIME_RANGES: TimeRange[] = [
  { id: "1m", label: "1m", afterSec: -60, points: 60, refreshMs: 2000 },
  { id: "5m", label: "5m", afterSec: -300, points: 120, refreshMs: 5000 },
  { id: "15m", label: "15m", afterSec: -900, points: 180, refreshMs: 10000 },
  { id: "1h", label: "1h", afterSec: -3600, points: 180, refreshMs: 30000 },
  { id: "24h", label: "24h", afterSec: -86400, points: 240, refreshMs: 60000 },
];

export const DEFAULT_RANGE = TIME_RANGES[1]; // 5m

/** Per-core CPU chart id (mock provides it; live needs cpu.cpuN wiring). */
export const CPU_PERCORE_CHART = "cpu.percore";

/** Alert thresholds. cpu/ram/disk are percentages; load is load1 per core. */
export interface Threshold {
  warn: number;
  crit: number;
}

export const THRESHOLDS: Record<string, Threshold> = {
  cpu: { warn: 75, crit: 90 },
  ram: { warn: 80, crit: 92 },
  disk: { warn: 80, crit: 92 },
  load: { warn: 0.7, crit: 1.0 },
};

/**
 * Anomaly detection parameters (shown read-only in Settings; the watcher reads
 * the env-overridable copies in src/lib/watch/config.ts). These are the display
 * defaults and the source of truth for the UI labels.
 */
export const ANOMALY_PARAMS = {
  zWarn: 3.5,
  zCrit: 5,
  warmupTicks: 30,
  halfLifeLabel: "~5 min",
} as const;

/**
 * Per-signal absolute floors. A signal whose value is below its floor cannot
 * raise an anomaly — prevents a tiny absolute jump near zero from yielding a
 * huge z-score (e.g. idle network blipping from 1→20 kbps).
 */
export const ANOMALY_FLOORS: Record<string, number> = {
  cpu: 8, // %
  ram: 5, // %
  load: 0.15, // per core
  net: 200, // kbps total
  io: 200, // KiB/s total
};

export interface DimensionStyle {
  id: string;
  label: string;
  color: string;
}

export interface MetricDef {
  chart: string;
  title: string;
  /** Short unit shown next to values. */
  unit: string;
  dimensions: DimensionStyle[];
}

/**
 * Purple-led accent palette (hex so Recharts can consume directly), tuned for a
 * light UI. Key names are kept stable for call sites; the hues are all in the
 * purple/violet/indigo/fuchsia family so charts stay on-theme on white.
 */
export const COLORS = {
  cyan: "#7c3aed", // primary purple
  blue: "#6366f1", // indigo
  violet: "#a855f7", // violet
  emerald: "#d946ef", // fuchsia
  amber: "#ec4899", // pink
  rose: "#c026d3", // magenta
  slate: "#c4b5fd", // soft violet-gray (free / available fills)
};

export const METRICS: Record<string, MetricDef> = {
  cpu: {
    chart: "system.cpu",
    title: "CPU",
    unit: "%",
    dimensions: [
      { id: "user", label: "User", color: COLORS.cyan },
      { id: "system", label: "System", color: COLORS.violet },
      { id: "nice", label: "Nice", color: COLORS.emerald },
      { id: "iowait", label: "I/O wait", color: COLORS.amber },
      { id: "softirq", label: "SoftIRQ", color: COLORS.rose },
    ],
  },
  ram: {
    chart: "system.ram",
    title: "Memory",
    unit: "MiB",
    dimensions: [
      { id: "used", label: "Used", color: COLORS.cyan },
      { id: "cached", label: "Cached", color: COLORS.violet },
      { id: "buffers", label: "Buffers", color: COLORS.emerald },
      { id: "free", label: "Free", color: COLORS.slate },
    ],
  },
  load: {
    chart: "system.load",
    title: "System load",
    unit: "",
    dimensions: [
      { id: "load1", label: "1 min", color: COLORS.cyan },
      { id: "load5", label: "5 min", color: COLORS.blue },
      { id: "load15", label: "15 min", color: COLORS.violet },
    ],
  },
  net: {
    chart: "system.net",
    title: "Network",
    unit: "kbps",
    dimensions: [
      { id: "received", label: "In", color: COLORS.emerald },
      { id: "sent", label: "Out", color: COLORS.rose },
    ],
  },
  io: {
    chart: "system.io",
    title: "Disk I/O",
    unit: "KiB/s",
    dimensions: [
      { id: "in", label: "Reads", color: COLORS.blue },
      { id: "out", label: "Writes", color: COLORS.amber },
    ],
  },
  disk: {
    chart: "disk_space._",
    title: "Disk space",
    unit: "GiB",
    dimensions: [
      { id: "used", label: "Used", color: COLORS.cyan },
      { id: "avail", label: "Available", color: COLORS.slate },
    ],
  },
};
