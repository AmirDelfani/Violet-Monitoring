/** Human-friendly formatters for metric values and labels. */

export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(digits)} ${units[i]}`;
}

/** Compact a raw number with thousands separators / k-M suffix. */
export function formatNumber(n: number, digits = 1): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(digits)}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(digits)}k`;
  return n.toFixed(abs < 10 && abs % 1 !== 0 ? digits : 0);
}

/** kilobits/s → adaptive Mbps/kbps. */
export function formatRate(kbps: number, digits = 1): string {
  const abs = Math.abs(kbps);
  if (abs >= 1000) return `${(kbps / 1000).toFixed(digits)} Mbps`;
  return `${kbps.toFixed(0)} kbps`;
}

export function formatPercent(v: number, digits = 1): string {
  return `${v.toFixed(digits)}%`;
}

export function formatClock(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function formatAxisTime(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** Sum a subset of dimensions in the latest sample. */
export function sumDims(latest: Record<string, number>, dims: string[]): number {
  return dims.reduce((acc, d) => acc + (latest[d] ?? 0), 0);
}
