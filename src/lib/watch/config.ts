/**
 * Single source of all watcher / alerting / notification tunables.
 * Parsed once from env with typed defaults. Importing this is side-effect-free.
 *
 * All knobs are env-overridable so a small box can dial cadence/sensitivity
 * without code changes. Defaults are tuned for a 2 vCPU / 4 GB target.
 */

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw == null || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function str(name: string, fallback = ""): string {
  const raw = process.env[name];
  return raw == null || raw.trim() === "" ? fallback : raw.trim();
}

export type NotifyLevel = "warn" | "crit";

export const WATCH = {
  /** Master switch. Set VIOLET_WATCHER=off to disable the server watcher. */
  enabled: str("VIOLET_WATCHER", "on").toLowerCase() !== "off",
  /** Metrics tick cadence (ms). Raise to 30000 on a 1-vCPU box. */
  intervalMs: num("VIOLET_WATCH_INTERVAL_MS", 10_000),
  /** Ticks of baseline learning before any anomaly may fire (cold-start guard). */
  warmup: num("VIOLET_WATCH_WARMUP", 30),
  /** z-score thresholds for anomaly warn / crit. */
  zWarn: num("VIOLET_WATCH_Z_WARN", 3.5),
  zCrit: num("VIOLET_WATCH_Z_CRIT", 5),
  /** Hysteresis: while firing, z must drop below (zWarn - this) to clear. */
  zExitBand: num("VIOLET_WATCH_Z_EXIT_BAND", 1.0),
  /** Consecutive breaching ticks before an alert fires. */
  debounce: num("VIOLET_WATCH_DEBOUNCE", 2),
  /** Ticks below the exit band required to resolve (hysteresis). */
  resolveTicks: num("VIOLET_WATCH_RESOLVE_TICKS", 3),
  /** Minimum gap between repeat notifications for one alert (ms). */
  cooldownMs: num("VIOLET_WATCH_COOLDOWN_MS", 1_800_000),
  /** EWMA smoothing factor (≈N=30, ~5-min half-life at 10s cadence). */
  alpha: num("VIOLET_WATCH_ALPHA", 0.065),
  /** History ring length kept in the snapshot (per signal). */
  historyLen: num("VIOLET_WATCH_HISTORY", 120),
  /** Per-fetch timeout when reading the agent in a tick (ms). */
  fetchTimeoutMs: num("VIOLET_WATCH_FETCH_TIMEOUT_MS", 4000),
} as const;

export const SMART = {
  intervalMs: num("VIOLET_SMART_INTERVAL_MS", 3_600_000),
  /** "fail" returns a synthetic failing drive (demo on macOS/mock). */
  fake: str("VIOLET_SMART_FAKE").toLowerCase(),
} as const;

export const NOTIFY = {
  /** Only dispatch at this level or above. */
  minLevel: (str("VIOLET_NOTIFY_MIN_LEVEL", "warn").toLowerCase() === "crit"
    ? "crit"
    : "warn") as NotifyLevel,
} as const;

/** Optional directory for the atomic alert-state snapshot (unset = memory only). */
export const STATE_DIR = str("VIOLET_STATE_DIR");
