/**
 * Shared types for the watcher: baselines, alert events, and the snapshot the
 * UI reads. Kept dependency-free and serializable (it crosses the API boundary
 * and may be persisted to disk).
 */

import type { AlertLevel } from "../alerts";

/** The five scalar signals under anomaly detection, plus derived ones. */
export type SignalId = "cpu" | "ram" | "load" | "net" | "io";

export type AlertReason = "threshold" | "anomaly" | "ttf" | "smart";

/** Per-signal EWMA baseline state (mean + variance) and warmup progress. */
export interface BaselineState {
  signal: SignalId;
  mean: number;
  variance: number;
  /** Ticks observed so far (gates warmup). */
  count: number;
  /** Latest observed value. */
  last: number;
  /** Latest z-score (0 until warm). */
  z: number;
}

/** A point kept in the per-signal history ring for the UI sparkline. */
export interface HistoryPoint {
  t: number;
  value: number;
  mean: number;
  /** mean ± k·sigma band half-width, for drawing the normal envelope. */
  band: number;
  z: number;
}

/** One active or recently-resolved alert. Keyed by `${signal}:${reason}`. */
export interface ActiveAlert {
  key: string;
  signal: string;
  reason: AlertReason;
  level: AlertLevel;
  label: string;
  message: string;
  valueText: string;
  z?: number;
  /** ms epoch when it first fired. */
  since: number;
  /** ms epoch of last state change. */
  updated: number;
  resolved: boolean;
}

export type AlertEventType = "fired" | "escalated" | "resolved" | "test";

/** Edge event emitted by the state machine; what notifications are built from. */
export interface AlertEvent {
  type: AlertEventType;
  key: string;
  signal: string;
  reason: AlertReason;
  level: AlertLevel;
  label: string;
  message: string;
  valueText: string;
  z?: number;
  at: number;
}

export interface SmartDrive {
  device: string;
  model: string;
  healthy: boolean;
  level: AlertLevel | "ok";
  reallocatedSectors: number;
  pendingSectors: number;
  temperatureC?: number;
  message: string;
}

/** Authoritative snapshot the UI reads from /api/alerts/state. */
export interface WatcherSnapshot {
  enabled: boolean;
  /** ms epoch of the last completed tick (0 if never). */
  lastTick: number;
  /** True if the agent was unreachable on the most recent tick. */
  nodeStale: boolean;
  warmup: { done: boolean; progress: number; total: number };
  baselines: Record<string, { mean: number; z: number; last: number }>;
  history: Record<string, HistoryPoint[]>;
  active: ActiveAlert[];
  /** Recently resolved, newest first (bounded). */
  recent: AlertEvent[];
  smart: SmartDrive[];
}
