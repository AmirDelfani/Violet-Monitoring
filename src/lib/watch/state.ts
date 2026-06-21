/**
 * Pure alert state machine. No I/O. Given the current set of "conditions" each
 * tick (a signal is breaching at warn/crit for some reason), it maintains
 * per-key alert lifecycle and emits edge events (fired / escalated / resolved)
 * that notifications are built from.
 *
 * Lifecycle per key (`${signal}:${reason}`):
 *   idle → (breach, debounce satisfied) → firing
 *   firing → (clear held resolveTicks) → idle  (emits resolved)
 *   firing → (level rises) → firing             (emits escalated)
 *   firing → (still firing, cooldown elapsed)   (emits re-notify as "fired")
 *
 * Debounce (consecutive breaching ticks) prevents single-sample flaps; the
 * resolve hold gives hysteresis on the way down. Cooldown bounds re-notify
 * spam for a persistent condition.
 */

import type { AlertLevel } from "../alerts";
import type { ActiveAlert, AlertEvent, AlertReason } from "./types";

/** A breach reported by the detector/threshold checks for one tick. */
export interface Condition {
  key: string;
  signal: string;
  reason: AlertReason;
  level: AlertLevel;
  label: string;
  message: string;
  valueText: string;
  z?: number;
}

interface Tracked extends ActiveAlert {
  /** True once debounce has been satisfied and a "fired" event was emitted. */
  firing: boolean;
  breachStreak: number;
  clearStreak: number;
  lastNotify: number;
}

export interface StateParams {
  debounce: number;
  resolveTicks: number;
  cooldownMs: number;
}

export class AlertMachine {
  private tracked = new Map<string, Tracked>();

  constructor(private params: StateParams) {}

  /** Restore active alerts (e.g. from a persisted snapshot) on boot. */
  hydrate(active: ActiveAlert[]): void {
    for (const a of active) {
      this.tracked.set(a.key, {
        ...a,
        firing: !a.resolved, // restored as already-firing
        breachStreak: this.params.debounce, // already proven before restart
        clearStreak: 0,
        lastNotify: a.updated,
      });
    }
  }

  /**
   * Advance the machine by one tick.
   * @param conditions breaches detected this tick (absent key = not breaching)
   * @param now ms epoch
   */
  tick(conditions: Condition[], now: number): AlertEvent[] {
    const events: AlertEvent[] = [];
    const byKey = new Map(conditions.map((c) => [c.key, c]));

    // 1. Advance / create tracked alerts for current breaches.
    for (const c of conditions) {
      let t = this.tracked.get(c.key);
      if (!t) {
        t = {
          key: c.key,
          signal: c.signal,
          reason: c.reason,
          level: c.level,
          label: c.label,
          message: c.message,
          valueText: c.valueText,
          z: c.z,
          since: now,
          updated: now,
          resolved: true, // not yet firing; flips on debounce
          firing: false,
          breachStreak: 0,
          clearStreak: 0,
          lastNotify: 0,
        };
        this.tracked.set(c.key, t);
      }

      t.breachStreak += 1;
      t.clearStreak = 0;
      t.message = c.message;
      t.valueText = c.valueText;
      t.z = c.z;
      t.updated = now;

      if (!t.firing) {
        // Pending → fire only once debounce is (re-)earned.
        if (t.breachStreak >= this.params.debounce) {
          t.firing = true;
          t.resolved = false;
          t.since = now;
          t.level = c.level;
          this.emit(events, "fired", t, now);
          t.lastNotify = now;
        }
      } else if (this.levelRank(c.level) > this.levelRank(t.level)) {
        t.level = c.level;
        this.emit(events, "escalated", t, now);
        t.lastNotify = now;
      } else if (now - t.lastNotify >= this.params.cooldownMs) {
        this.emit(events, "fired", t, now); // re-notify a persistent alert
        t.lastNotify = now;
      } else {
        t.level = c.level; // silent level tracking (e.g. crit→warn)
      }
    }

    // 2. Decay alerts no longer breaching; resolve only those actually firing.
    for (const t of this.tracked.values()) {
      if (byKey.has(t.key)) continue;
      t.clearStreak += 1;
      t.breachStreak = 0;
      if (t.clearStreak >= this.params.resolveTicks) {
        if (t.firing && !t.resolved) {
          this.emit(events, "resolved", t, now);
        }
        // Drop back to pending: a future breach must re-earn debounce.
        t.firing = false;
        t.resolved = true;
        t.updated = now;
      }
    }

    // 3. Garbage-collect long-resolved entries.
    for (const [key, t] of this.tracked) {
      if (t.resolved && now - t.updated > this.params.cooldownMs) {
        this.tracked.delete(key);
      }
    }

    return events;
  }

  active(): ActiveAlert[] {
    return [...this.tracked.values()]
      .filter((t) => t.firing && !t.resolved)
      .map((t) => this.toActive(t))
      .sort((a, b) => this.levelRank(b.level) - this.levelRank(a.level) || a.since - b.since);
  }

  private emit(events: AlertEvent[], type: AlertEvent["type"], t: Tracked, at: number): void {
    events.push({
      type,
      key: t.key,
      signal: t.signal,
      reason: t.reason,
      level: t.level,
      label: t.label,
      message: t.message,
      valueText: t.valueText,
      z: t.z,
      at,
    });
  }

  private toActive(t: Tracked): ActiveAlert {
    return {
      key: t.key,
      signal: t.signal,
      reason: t.reason,
      level: t.level,
      label: t.label,
      message: t.message,
      valueText: t.valueText,
      z: t.z,
      since: t.since,
      updated: t.updated,
      resolved: t.resolved,
    };
  }

  private levelRank(l: AlertLevel): number {
    return l === "crit" ? 2 : 1;
  }
}
