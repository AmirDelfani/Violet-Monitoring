/**
 * The watcher singleton. Owns the polling loop, detection, the alert state
 * machine, notification dispatch, and the snapshot the UI reads.
 *
 * Lifecycle & safety:
 * - Single instance via a globalThis Symbol (survives HMR / double register()).
 * - Self-scheduling unref setTimeout chain (never setInterval) → no overlapping
 *   ticks if a tick runs long; an idle process can still exit.
 * - Every tick is try/caught; a failed agent read marks the node stale and
 *   SKIPS baseline updates (a data gap must not read as a spike).
 * - Reads the data layer IN-PROCESS (never HTTP to its own routes).
 *
 * Server-only; started from src/instrumentation.ts after a runtime guard.
 */

import "server-only";
import { WATCH, SMART } from "./config";
import { ANOMALY_FLOORS, THRESHOLDS } from "../metrics";
import { initBaseline, update, type DetectorParams } from "./detector";
import { AlertMachine, type Condition } from "./state";
import { sampleSignals, readCores, SIGNAL_LABELS, type SignalSample } from "./signals";
import { readSmart } from "./smart";
import { dispatch } from "../notify";
import { getMinLevel } from "../notify/config-store";
import { load, markDirty, maybeFlush, type PersistedState } from "./persist";
import type {
  AlertEvent,
  BaselineState,
  HistoryPoint,
  SignalId,
  SmartDrive,
  WatcherSnapshot,
} from "./types";

const KEY = Symbol.for("violet.watcher");
type Holder = { [KEY]?: Watcher };

const SIGNALS: SignalId[] = ["cpu", "ram", "load", "net", "io"];
const Z_BAND_K = 2; // band half-width drawn on sparklines (±2σ)

const detectorParams: DetectorParams = {
  alpha: WATCH.alpha,
  zWarn: WATCH.zWarn,
  zCrit: WATCH.zCrit,
  warmup: WATCH.warmup,
  floors: ANOMALY_FLOORS,
  exitBand: WATCH.zExitBand,
};

class Watcher {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private cores = 1;
  private baselines = new Map<SignalId, BaselineState>();
  private history = new Map<SignalId, HistoryPoint[]>();
  private machine = new AlertMachine({
    debounce: WATCH.debounce,
    resolveTicks: WATCH.resolveTicks,
    cooldownMs: WATCH.cooldownMs,
  });
  private lastTick = 0;
  private nodeStale = false;
  private ticks = 0;
  private smart: SmartDrive[] = [];
  private lastSmart = 0;
  /** Signals the detector flagged anomalous on the prior tick — drives the
   *  alpha/4 learning slowdown without the one-tick lag of machine.active(). */
  private anomalous = new Set<SignalId>();
  private recent: AlertEvent[] = [];

  constructor() {
    for (const s of SIGNALS) {
      this.baselines.set(s, initBaseline(s));
      this.history.set(s, []);
    }
  }

  async start(): Promise<void> {
    this.cores = await readCores();
    await this.restore();
    this.scheduleNext(0);
    this.installSignals();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private scheduleNext(delay: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.runTick(), delay);
    // Don't keep the event loop alive solely for the watcher.
    (this.timer as { unref?: () => void }).unref?.();
  }

  private async runTick(): Promise<void> {
    const now = Date.now();
    try {
      // Refresh SMART on its own (slow) cadence; keep the last reading otherwise.
      if (now - this.lastSmart >= SMART.intervalMs || this.lastSmart === 0) {
        this.smart = await readSmart().catch(() => []);
        this.lastSmart = now;
      }

      const samples = await sampleSignals(this.cores);
      if (!samples) {
        // Data gap: don't update baselines (a gap is not a spike) and don't run
        // the state machine (so metric alerts neither fire nor resolve on bad
        // data). SMART alerts are unaffected; they re-evaluate on recovery.
        this.nodeStale = true;
      } else {
        this.nodeStale = false;
        await this.process(samples, now);
      }
    } catch (err) {
      // Never let a tick kill the loop.
      this.logOnce(err);
    } finally {
      this.lastTick = now;
      this.ticks += 1;
      await maybeFlush(() => this.persistState(), now);
      this.scheduleNext(WATCH.intervalMs);
    }
  }

  private async process(samples: SignalSample[], now: number): Promise<void> {
    const conditions: Condition[] = [];
    const nextAnomalous = new Set<SignalId>();

    for (const s of samples) {
      const base = this.baselines.get(s.signal)!;
      // Use the prior tick's anomaly classification (not the lagged machine
      // state) to decide the learning slowdown, so alpha/4 engages on the very
      // tick a spike begins rather than one tick late.
      const res = update(base, s.value, detectorParams, this.anomalous.has(s.signal));

      // History ring (for sparklines).
      const sigma = Math.sqrt(base.variance);
      const hist = this.history.get(s.signal)!;
      hist.push({ t: now, value: s.value, mean: base.mean, band: Z_BAND_K * sigma, z: res.z });
      if (hist.length > WATCH.historyLen) hist.shift();

      if (res.level) nextAnomalous.add(s.signal);

      // Anomaly condition.
      if (res.level) {
        conditions.push({
          key: `${s.signal}:anomaly`,
          signal: s.signal,
          reason: "anomaly",
          level: res.level,
          label: SIGNAL_LABELS[s.signal],
          message: `${SIGNAL_LABELS[s.signal]} anomaly: ${s.value}${s.unit} is ${res.z >= 0 ? "well above" : "well below"} normal (z=${res.z.toFixed(1)})`,
          valueText: `${s.value}${s.unit}`,
          z: Number(res.z.toFixed(2)),
        });
      }

      // Threshold condition (reuses the existing THRESHOLDS map).
      const thr = thresholdFor(s.signal);
      if (thr) {
        const lvl = s.value >= thr.crit ? "crit" : s.value >= thr.warn ? "warn" : null;
        if (lvl) {
          conditions.push({
            key: `${s.signal}:threshold`,
            signal: s.signal,
            reason: "threshold",
            level: lvl,
            label: SIGNAL_LABELS[s.signal],
            message: `${SIGNAL_LABELS[s.signal]} ${s.value}${s.unit} crossed the ${lvl} threshold (≥ ${thr[lvl]})`,
            valueText: `${s.value}${s.unit}`,
          });
        }
      }
    }

    this.anomalous = nextAnomalous;
    markDirty();
    // SMART conditions ride the same single tick so the state machine sees one
    // complete view of all breaches per cycle (no double-tick).
    const events = this.machine.tick([...conditions, ...this.smartConditions()], now);
    await this.handleEvents(events, now);
  }

  /** Current SMART breaches as state-machine conditions (from the last read). */
  private smartConditions(): Condition[] {
    const out: Condition[] = [];
    for (const d of this.smart) {
      if (d.level === "ok") continue;
      out.push({
        key: `smart:${d.device}`,
        signal: "disk",
        reason: "smart",
        level: d.level,
        label: "Disk health",
        message: `${d.model} (${d.device}): ${d.message}`,
        valueText: d.healthy ? "healthy" : "at risk",
      });
    }
    return out;
  }

  private async handleEvents(events: AlertEvent[], now: number): Promise<void> {
    if (events.length === 0) return;
    for (const e of events) {
      this.recent.unshift(e);
    }
    this.recent = this.recent.slice(0, 50);

    // Force an immediate persist flush when a new alert fires.
    if (events.some((e) => e.type === "fired" || e.type === "escalated")) {
      await maybeFlush(() => this.persistState(), now, true);
    }

    // Notify on edges, honoring the min-level floor.
    for (const e of events) {
      const notify = e.type === "resolved" || meetsLevel(e.level);
      if (!notify) continue;
      const title =
        e.type === "resolved"
          ? `Resolved: ${e.label}`
          : `${e.level === "crit" ? "Critical" : "Warning"}: ${e.label}`;
      await dispatch({
        level: e.level,
        kind: e.type,
        title: `Violet Monitoring — ${title}`,
        body: e.message,
      }).catch(() => {});
    }
  }

  snapshot(): WatcherSnapshot {
    const baselines: WatcherSnapshot["baselines"] = {};
    const history: WatcherSnapshot["history"] = {};
    for (const s of SIGNALS) {
      const b = this.baselines.get(s)!;
      baselines[s] = { mean: round(b.mean), z: round(b.z, 2), last: round(b.last) };
      history[s] = this.history.get(s)!;
    }
    const warmDone = [...this.baselines.values()].every((b) => b.count >= WATCH.warmup);
    const progress = Math.min(
      WATCH.warmup,
      Math.min(...[...this.baselines.values()].map((b) => b.count)),
    );
    return {
      enabled: true,
      lastTick: this.lastTick,
      nodeStale: this.nodeStale,
      warmup: { done: warmDone, progress, total: WATCH.warmup },
      baselines,
      history,
      active: this.machine.active(),
      recent: this.recent.slice(0, 20),
      smart: this.smart,
    };
  }

  private persistState(): PersistedState {
    return {
      version: 1,
      savedAt: Date.now(),
      baselines: [...this.baselines.values()].map((b) => ({ ...b })),
      active: this.machine.active(),
    };
  }

  private async restore(): Promise<void> {
    const saved = await load();
    if (!saved) return;
    for (const b of saved.baselines) {
      if (this.baselines.has(b.signal)) this.baselines.set(b.signal, { ...b });
    }
    this.machine.hydrate(saved.active);
  }

  private installSignals(): void {
    const flush = () => {
      void maybeFlush(() => this.persistState(), Date.now(), true);
    };
    process.once("SIGTERM", flush);
    process.once("SIGINT", flush);
  }

  private loggedAt = 0;
  private logOnce(err: unknown): void {
    const now = Date.now();
    if (now - this.loggedAt < 60_000) return;
    this.loggedAt = now;
    console.warn("[violet-watcher] tick error:", err instanceof Error ? err.message : err);
  }
}

function thresholdFor(signal: SignalId): { warn: number; crit: number } | null {
  if (signal === "cpu") return THRESHOLDS.cpu;
  if (signal === "ram") return THRESHOLDS.ram;
  if (signal === "load") return THRESHOLDS.load;
  return null; // net/io have no fixed threshold — anomaly-only
}

function meetsLevel(level: "warn" | "crit"): boolean {
  return getMinLevel() === "warn" ? true : level === "crit";
}

function round(n: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

// --- singleton accessors ----------------------------------------------------

export function getWatcher(): Watcher | null {
  return (globalThis as Holder)[KEY] ?? null;
}

export async function startWatcher(): Promise<void> {
  const g = globalThis as Holder;
  if (g[KEY]) return; // already running
  const w = new Watcher();
  g[KEY] = w;
  await w.start();
}

export function emptySnapshot(): WatcherSnapshot {
  return {
    enabled: false,
    lastTick: 0,
    nodeStale: false,
    warmup: { done: false, progress: 0, total: WATCH.warmup },
    baselines: {},
    history: {},
    active: [],
    recent: [],
    smart: [],
  };
}
