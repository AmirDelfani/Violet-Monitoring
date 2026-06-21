"use client";

/** Client data hooks: SWR polling against our own API routes. */

import useSWR from "swr";
import type { DiskInfo, MetricSeries, NodeInfo, ProjectUsage } from "./agent/types";
import { METRICS, type TimeRange } from "./metrics";
import { buildAlerts, type Alert } from "./alerts";
import { sumDims } from "./format";
import type { WatcherSnapshot, SmartDrive } from "./watch/types";
import type { ChannelStatus, NotifyConfigView } from "./notify/types";

async function fetcher<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || `Request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function useNodeInfo() {
  const { data, error, isLoading } = useSWR<NodeInfo>("/api/agent/info", fetcher, {
    refreshInterval: 60000,
    revalidateOnFocus: false,
  });
  return { info: data, error, isLoading };
}

export function useMetric(chart: string, range: TimeRange) {
  const url = `/api/agent/data?chart=${encodeURIComponent(chart)}&after=${range.afterSec}&points=${range.points}`;
  const { data, error, isLoading } = useSWR<MetricSeries>(url, fetcher, {
    refreshInterval: range.refreshMs,
    revalidateOnFocus: false,
    keepPreviousData: true,
  });
  return { series: data, error, isLoading };
}

export function useDisks(refreshMs = 5000) {
  const { data, error, isLoading } = useSWR<DiskInfo[]>("/api/agent/disks", fetcher, {
    refreshInterval: refreshMs,
    revalidateOnFocus: false,
    keepPreviousData: true,
  });
  return { disks: data, error, isLoading };
}

export function useProjects(refreshMs = 3000) {
  const { data, error, isLoading } = useSWR<ProjectUsage[]>("/api/agent/projects", fetcher, {
    refreshInterval: refreshMs,
    revalidateOnFocus: false,
    keepPreviousData: true,
  });
  return { projects: data, error, isLoading };
}

/** Authoritative alert/anomaly state computed by the server-side watcher. */
export function useAlertState(refreshMs = 5000) {
  const { data, error, isLoading } = useSWR<WatcherSnapshot>("/api/alerts/state", fetcher, {
    refreshInterval: refreshMs,
    revalidateOnFocus: false,
    keepPreviousData: true,
  });
  return { snapshot: data, error, isLoading };
}

export interface ChannelsResponse {
  minLevel: "warn" | "crit";
  channels: ChannelStatus[];
}

export function useNotifyChannels(refreshMs = 15000) {
  const { data, error, isLoading, mutate } = useSWR<ChannelsResponse>(
    "/api/alerts/channels",
    fetcher,
    { refreshInterval: refreshMs, revalidateOnFocus: false },
  );
  return { channels: data?.channels, minLevel: data?.minLevel, error, isLoading, refresh: mutate };
}

/** Editable channel config for the settings UI (no polling — fetched on mount,
 *  re-validated after each save). Secret values are never returned. */
export function useNotifyConfig() {
  const { data, error, isLoading, mutate } = useSWR<NotifyConfigView>(
    "/api/alerts/config",
    fetcher,
    { revalidateOnFocus: false },
  );
  return { config: data, error, isLoading, refresh: mutate };
}

export function useSmart(refreshMs = 60000) {
  const { data, error, isLoading } = useSWR<SmartDrive[]>("/api/agent/smart", fetcher, {
    refreshInterval: refreshMs,
    revalidateOnFocus: false,
    keepPreviousData: true,
  });
  return { drives: data, error, isLoading };
}

/**
 * Computes live alerts from current CPU / memory / disk / load values.
 * Reuses the same SWR keys as the panels, so no extra network cost.
 */
export function useAlerts(range: TimeRange, info?: NodeInfo): { alerts: Alert[] } {
  const cpu = useMetric(METRICS.cpu.chart, range);
  const ram = useMetric(METRICS.ram.chart, range);
  const load = useMetric(METRICS.load.chart, range);
  const { disks } = useDisks();

  const cpuBusy = cpu.series
    ? Math.min(100, sumDims(cpu.series.latest, METRICS.cpu.dimensions.map((d) => d.id)))
    : undefined;

  const ramTotalMiB = info ? info.ramTotalBytes / 1048576 : 0;
  const ramPct =
    ram.series && ramTotalMiB ? ((ram.series.latest.used ?? 0) / ramTotalMiB) * 100 : undefined;

  let diskPct: number | undefined;
  let diskMount: string | undefined;
  if (disks?.length) {
    const worst = disks.reduce((a, b) =>
      b.usedBytes / b.totalBytes > a.usedBytes / a.totalBytes ? b : a,
    );
    diskPct = (worst.usedBytes / worst.totalBytes) * 100;
    diskMount = worst.mount;
  }

  const loadPerCore =
    load.series && info?.cores ? (load.series.latest.load1 ?? 0) / info.cores : undefined;

  return { alerts: buildAlerts({ cpuBusy, ramPct, diskPct, diskMount, loadPerCore }) };
}

// --- Files browser ----------------------------------------------------------

export interface FileEntry {
  name: string;
  type: "dir" | "file";
  size: number;
  mtime: number;
}
export interface DirListing {
  root: string;
  publicRoot: string;
  path: string;
  entries: FileEntry[];
}

export function useFiles(path: string) {
  const { data, error, isLoading, mutate } = useSWR<DirListing>(
    `/api/files/list?path=${encodeURIComponent(path)}`,
    fetcher,
    { revalidateOnFocus: false, keepPreviousData: true },
  );
  return { listing: data, error, isLoading, refresh: mutate };
}

// --- Auth -------------------------------------------------------------------

export interface AuthState {
  authEnabled: boolean;
  authenticated: boolean;
}

/** Panel auth status — drives the logout button and "unprotected" banner. */
export function useAuth() {
  const { data } = useSWR<AuthState>("/api/auth/me", fetcher, {
    refreshInterval: 60000,
    revalidateOnFocus: false,
  });
  return { auth: data };
}
