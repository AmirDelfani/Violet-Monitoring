/**
 * Pure anomaly detector. No I/O, no timers — fully unit-testable like alerts.ts.
 *
 * Per signal we keep an EWMA estimate of the mean and of the variance. The
 * z-score is (value - mean) / sigma. A value is "anomalous" when |z| exceeds a
 * threshold AND the value clears a per-signal absolute floor AND warmup is done.
 *
 * Anti-poisoning: while an anomaly is firing we keep learning, but at a quarter
 * of the normal rate (alphaFiring = alpha/4). A transient spike then can't drag
 * the mean up to itself (so it doesn't auto-"resolve" by being learned), yet a
 * genuine new plateau is eventually accepted so an alert never sticks forever.
 */

import type { BaselineState, SignalId } from "./types";

export interface DetectorParams {
  alpha: number;
  zWarn: number;
  zCrit: number;
  warmup: number;
  floors: Record<string, number>;
  /** Hysteresis: while firing, z must fall below (zWarn - exitBand) to clear. */
  exitBand: number;
}

export interface DetectResult {
  z: number;
  /** null = normal; otherwise the anomaly severity. */
  level: "warn" | "crit" | null;
  /** True once enough samples have been seen to trust the baseline. */
  warm: boolean;
}

export function initBaseline(signal: SignalId): BaselineState {
  return { signal, mean: 0, variance: 0, count: 0, last: 0, z: 0 };
}

/**
 * Update a baseline with a new observation and classify it.
 * @param firing whether this signal currently has an active anomaly alert
 *               (slows learning to avoid the spike poisoning its own baseline)
 */
export function update(
  base: BaselineState,
  value: number,
  params: DetectorParams,
  firing: boolean,
): DetectResult {
  base.last = value;

  // Seed on first observation.
  if (base.count === 0) {
    base.mean = value;
    base.variance = 0;
    base.count = 1;
    base.z = 0;
    return { z: 0, level: null, warm: false };
  }

  const warm = base.count >= params.warmup;
  const sigma = Math.sqrt(base.variance);
  // Guard against zero/near-zero spread (flat signal) and any non-finite sigma.
  const safeSigma = !Number.isFinite(sigma) || sigma < 1e-9 ? 1e-9 : sigma;
  const z = (value - base.mean) / safeSigma;
  base.z = warm ? z : 0;

  // Classify before updating, so the current value is judged against the
  // baseline as it was (not after absorbing this value).
  //
  // Hysteresis: a value that is ALREADY firing only needs to clear the lower
  // (zWarn - exitBand) bar to stay anomalous. This stops fire/resolve flapping
  // as the (slowly-learning) mean creeps toward a sustained spike and z drifts
  // back down across the warn line.
  const floor = params.floors[base.signal] ?? 0;
  const enter = params.zWarn;
  const stay = Math.max(0, params.zWarn - params.exitBand);
  let level: "warn" | "crit" | null = null;
  if (warm && value >= floor) {
    const az = Math.abs(z);
    if (az >= params.zCrit) level = "crit";
    else if (az >= enter) level = "warn";
    else if (firing && az >= stay) level = "warn"; // held by hysteresis
  }

  // EWMA update of mean and variance (West's incremental form). Variance is
  // floored at 0 to absorb floating-point drift over long runs.
  const a = firing ? params.alpha / 4 : params.alpha;
  const diff = value - base.mean;
  const incr = a * diff;
  base.mean += incr;
  base.variance = Math.max(0, (1 - a) * (base.variance + diff * incr));
  base.count += 1;

  return { z, level, warm };
}
