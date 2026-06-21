/**
 * Type definitions for the the Violet agent REST API contract and our normalized shapes.
 *
 * The UI never sees raw the Violet agent responses — our API routes normalize everything
 * into the `NodeInfo` / `MetricSeries` shapes below. This keeps the frontend
 * decoupled from the Violet agent's quirks (newest-first ordering, jsonwrap envelope,
 * string-typed numbers in /api/v1/info, etc.) and means swapping the mock
 * backend for a live agent is purely an env-var change.
 */

/** Raw `/api/v1/data?...&format=json&options=jsonwrap` envelope from the Violet agent. */
export interface AgentDataResponse {
  api: number;
  id: string;
  name: string;
  update_every: number;
  view_update_every: number;
  units: string;
  after: number; // unix seconds
  before: number; // unix seconds
  dimension_names: string[];
  dimension_ids: string[];
  latest_values: number[];
  view_latest_values: number[];
  dimensions: number;
  points: number;
  format: string;
  result: {
    labels: string[]; // ["time", ...dimensions]
    data: number[][]; // rows: [unixSeconds, v1, v2, ...] — the Violet agent returns newest-first
  };
  min: number;
  max: number;
}

/** Subset of `/api/v1/info` we care about (the Violet agent types most numbers as strings). */
export interface AgentInfoResponse {
  version: string;
  mirrored_hosts: string[];
  os_name: string;
  os_id: string;
  os_version: string;
  kernel_name: string;
  kernel_version: string;
  architecture: string;
  cores_total: string;
  ram_total: string;
  total_disk_space: string;
  cpu_freq: string;
  host_labels?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Normalized shapes consumed by the UI
// ---------------------------------------------------------------------------

export type DataSource = "live" | "mock";

export interface NodeInfo {
  source: DataSource;
  hostname: string;
  version: string;
  os: string;
  osVersion: string;
  kernel: string;
  architecture: string;
  cpuModel: string;
  cores: number;
  ramTotalBytes: number;
  diskTotalBytes: number;
}

/** One sample across all dimensions of a chart. `t` is unix milliseconds. */
export interface MetricPoint {
  t: number;
  [dimension: string]: number;
}

export interface MetricSeries {
  source: DataSource;
  chart: string;
  units: string;
  updateEvery: number;
  dimensions: string[];
  /** Ascending by time so charting libs render left→right. */
  points: MetricPoint[];
  /** Latest value per dimension. */
  latest: Record<string, number>;
}

/** A mounted filesystem / disk, normalized for the per-disk panel. */
export interface DiskInfo {
  mount: string;
  fs: string;
  usedBytes: number;
  totalBytes: number;
  /** Instantaneous throughput, KiB/s. */
  readKiBs: number;
  writeKiBs: number;
}

export type ProjectStatus = "running" | "idle" | "warn";

/** Resource usage attributed to a project (a directory under /opt). */
export interface ProjectUsage {
  name: string;
  path: string;
  cpuPercent: number;
  memBytes: number;
  memPercent: number;
  diskBytes: number;
  processes: number;
  status: ProjectStatus;
  children?: ProjectUsage[];
}
