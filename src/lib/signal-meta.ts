/**
 * Client-safe signal metadata (labels + units) for the anomaly UI.
 * Mirrors the server-side signal identities in src/lib/watch/signals.ts, but
 * carries no server-only imports so client components can use it.
 */
export const SIGNAL_META: Record<string, { label: string; unit: string }> = {
  cpu: { label: "CPU", unit: "%" },
  ram: { label: "Memory", unit: "%" },
  load: { label: "Load", unit: "/core" },
  net: { label: "Network", unit: "kbps" },
  io: { label: "Disk I/O", unit: "KiB/s" },
};
