/**
 * Server-only data access. Talks to a live Violet agent when VIOLET_AGENT_URL
 * is set, otherwise to the in-process mock. Both paths produce the same raw
 * agent shapes, which `normalize*` collapses into the UI's types.
 *
 * This module must only be imported from server code (API route handlers and
 * the in-process watcher).
 */

import "server-only";
import { readdirSync, statSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { clearTimeout, setTimeout } from "node:timers";
import { DATA_SOURCE, AGENT_BASE_URL, USE_MOCK } from "./config";
import { mockData, mockDisks, mockInfo } from "./mock";
import { applyIncidentToSeries, applyIncidentToDisks } from "./incident";
import type {
  DiskInfo,
  MetricPoint,
  MetricSeries,
  AgentDataResponse,
  AgentInfoResponse,
  NodeInfo,
  ProjectUsage,
} from "./types";

const LIVE_TIMEOUT_MS = 4000;
const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

interface AgentChartsResponse {
  charts: Record<
    string,
    {
      id: string;
      name: string;
      context?: string;
      units?: string;
      dimensions?: Record<string, { name?: string }>;
      chart_labels?: Record<string, string>;
    }
  >;
}

interface DockerContainer {
  Names?: string[];
  Image?: string;
  Labels?: Record<string, string>;
}

interface ProjectDir {
  name: string;
  path: string;
  diskBytes: number;
}

interface ServiceUsage extends ProjectUsage {
  image?: string;
  key: string;
}

async function liveFetch<T>(path: string, timeoutMs = LIVE_TIMEOUT_MS): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${AGENT_BASE_URL}${path}`, {
      signal: ctrl.signal,
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (!res.ok) throw new Error(`the Violet agent ${path} → HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Info
// ---------------------------------------------------------------------------

export async function getNodeInfo(): Promise<NodeInfo> {
  const raw = USE_MOCK ? mockInfo() : await liveFetch<AgentInfoResponse>("/api/v1/info");
  return normalizeInfo(raw);
}

function normalizeInfo(raw: AgentInfoResponse): NodeInfo {
  return {
    source: DATA_SOURCE,
    hostname: raw.mirrored_hosts?.[0] ?? "unknown",
    version: raw.version,
    os: raw.os_name,
    osVersion: raw.os_version,
    kernel: `${raw.kernel_name} ${raw.kernel_version}`.trim(),
    architecture: raw.architecture,
    cpuModel: raw.host_labels?._system_cpu_model ?? "unknown",
    cores: toInt(raw.cores_total),
    ramTotalBytes: toInt(raw.ram_total),
    diskTotalBytes: toInt(raw.total_disk_space),
  };
}

// ---------------------------------------------------------------------------
// Time-series data
// ---------------------------------------------------------------------------

export async function getMetric(
  chart: string,
  afterSec: number,
  points: number,
): Promise<MetricSeries> {
  let raw: AgentDataResponse;
  if (USE_MOCK) {
    raw = mockData(chart, afterSec, points);
  } else {
    const liveChart = await resolveLiveChart(chart);
    const qs = new URLSearchParams({
      chart: liveChart,
      after: String(afterSec),
      points: String(points),
      group: "average",
      format: "json",
      options: "jsonwrap|nonzero",
    });
    try {
      raw = await liveFetch<AgentDataResponse>(`/api/v1/data?${qs.toString()}`);
    } catch (err) {
      if (chart !== "cpu.percore") throw err;
      return getLiveCpuFallback(afterSec, points);
    }
  }
  const series = normalizeData(raw);
  // In mock mode, overlay any active synthetic incident so an injected spike is
  // seen identically by the watcher (real detection) and drawn on the charts.
  return USE_MOCK ? applyIncidentToSeries(series) : series;
}

function normalizeData(raw: AgentDataResponse): MetricSeries {
  const labels = raw.result?.labels ?? [];
  const fallbackDims = labels.slice(1); // drop "time"
  const dims = raw.dimension_ids?.length === fallbackDims.length ? raw.dimension_ids : fallbackDims;
  const rows = raw.result?.data ?? [];

  // the Violet agent returns newest-first; sort ascending for charting.
  const points: MetricPoint[] = rows
    .map((row) => {
      const point: MetricPoint = { t: row[0] * 1000 };
      dims.forEach((d, i) => (point[d] = row[i + 1]));
      return point;
    })
    .sort((a, b) => a.t - b.t);

  const latest: Record<string, number> = {};
  dims.forEach((d, i) => (latest[d] = raw.latest_values?.[i] ?? 0));

  return {
    source: DATA_SOURCE,
    chart: raw.id,
    units: raw.units,
    updateEvery: raw.view_update_every || raw.update_every || 1,
    dimensions: dims,
    points,
    latest,
  };
}

async function getLiveCpuFallback(afterSec: number, points: number): Promise<MetricSeries> {
  const raw = await fetchLiveMetric("system.cpu", afterSec, points);
  const aggregate = normalizeData(raw);
  const busyDims = aggregate.dimensions.filter((d) => d !== "idle");

  return {
    ...aggregate,
    chart: "system.cpu",
    units: "%",
    dimensions: ["total"],
    points: aggregate.points.map((point) => ({
      t: point.t,
      total: sumValues(point, busyDims),
    })),
    latest: { total: sumValues(aggregate.latest, busyDims) },
  };
}

// ---------------------------------------------------------------------------
// Disks
// ---------------------------------------------------------------------------

export async function getDisks(): Promise<DiskInfo[]> {
  if (USE_MOCK) return applyIncidentToDisks(mockDisks());
  const charts = await getLiveCharts();
  const spaceCharts = Object.keys(charts.charts)
    .filter((id) => charts.charts[id]?.context === "disk.space" || id.startsWith("disk_space."))
    .sort((a, b) => mountFromDiskSpaceChart(a).localeCompare(mountFromDiskSpaceChart(b)));
  const ioCharts = Object.keys(charts.charts)
    .filter((id) => charts.charts[id]?.context === "disk.io" || /^disk\.[^.]+$/.test(id))
    .sort();

  const firstIo = ioCharts[0]
    ? normalizeData(await fetchLiveMetric(ioCharts[0], -300, 1).catch(() => emptyMetric("disk.io")))
    : undefined;

  return Promise.all(
    spaceCharts.map(async (chart) => {
      const series = normalizeData(await fetchLiveMetric(chart, -300, 1));
      const usedGiB = series.latest.used ?? 0;
      const availGiB = series.latest.avail ?? 0;
      const reservedGiB = series.latest.reserved_for_root ?? series.latest["reserved for root"] ?? 0;

      return {
        mount: mountFromDiskSpaceChart(chart),
        fs: "disk",
        usedBytes: Math.max(0, usedGiB * GIB),
        totalBytes: Math.max(1, (usedGiB + availGiB + reservedGiB) * GIB),
        readKiBs: Math.abs(firstIo?.latest.reads ?? firstIo?.latest.read ?? firstIo?.latest.in ?? 0),
        writeKiBs: Math.abs(firstIo?.latest.writes ?? firstIo?.latest.write ?? firstIo?.latest.out ?? 0),
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Per-project usage (directories under /opt)
// ---------------------------------------------------------------------------

const PROJECTS_ROOT = process.env.PROJECTS_ROOT || "/opt";
const DOCKER_SOCKET = process.env.DOCKER_SOCKET || "/var/run/docker.sock";
const SAMPLE_PROJECTS = ["api-gateway", "postgres", "redis", "web-frontend", "worker-queue", "grafana"];
const RAM_TOTAL_BYTES = 17_179_869_184;
const PROJECT_DIR_CACHE_MS = 30_000;
let projectDirCache: { at: number; dirs: ProjectDir[] } | undefined;

export async function getProjects(): Promise<ProjectUsage[]> {
  if (!USE_MOCK) return getLiveProjects();

  let names: string[] = [];
  try {
    names = readdirSync(PROJECTS_ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "homebrew" && d.name !== "lost+found")
      .map((d) => d.name);
  } catch {
    /* /opt unreadable — fall through to sample */
  }
  if (names.length === 0) names = SAMPLE_PROJECTS;

  const now = Date.now() / 1000;
  return names
    .slice(0, 16)
    .map((name, i) => synthProject(name, i, now))
    .sort((a, b) => b.cpuPercent - a.cpuPercent);
}

async function getLiveProjects(): Promise<ProjectUsage[]> {
  const charts = await getLiveCharts();
  const cpuCharts = Object.keys(charts.charts)
    .filter((id) => charts.charts[id]?.context === "cgroup.cpu" && id.startsWith("cgroup_") && id.endsWith(".cpu"))
    .sort();
  const ramTotal = (await getNodeInfo()).ramTotalBytes || RAM_TOTAL_BYTES;
  const projectDirs = getProjectDirs();
  const containers = await getDockerContainers();
  const containersByName = new Map(
    containers.flatMap((container) =>
      (container.Names ?? []).map((name) => [name.replace(/^\//, ""), container] as const),
    ),
  );

  const services: ServiceUsage[] = await Promise.all(
    cpuCharts.slice(0, 24).map(async (cpuChart) => {
      const key = cpuChart.slice("cgroup_".length, -".cpu".length);
      const name = decodeCgroupName(key);
      const meta = charts.charts[cpuChart];
      const container = containersByName.get(name);
      const [cpu, mem, pids] = await Promise.all([
        fetchLiveMetric(cpuChart, -300, 1).catch(() => undefined),
        fetchLiveMetric(`cgroup_${key}.mem`, -300, 1).catch(() => undefined),
        fetchLiveMetric(`cgroup_${key}.pids_current`, -300, 1).catch(() => undefined),
      ]);

      const cpuSeries = cpu ? normalizeData(cpu) : undefined;
      const memSeries = mem ? normalizeData(mem) : undefined;
      const pidsSeries = pids ? normalizeData(pids) : undefined;
      const cpuPercent = cpuSeries ? round2(sumValues(cpuSeries.latest, cpuSeries.dimensions)) : 0;
      const memMiB = memSeries ? sumValues(memSeries.latest, memSeries.dimensions) : 0;
      const memBytes = Math.max(0, Math.round(memMiB * MIB));
      const processes = Math.max(0, Math.round(pidsSeries?.latest.pids ?? 0));
      const status: ProjectUsage["status"] = cpuPercent >= 80 ? "warn" : cpuPercent < 0.1 ? "idle" : "running";

      return {
        name,
        path: `cgroup:${name}`,
        cpuPercent,
        memBytes,
        memPercent: round2((memBytes / ramTotal) * 100),
        diskBytes: 0,
        processes,
        status,
        image: container?.Image ?? meta?.chart_labels?.image,
        key,
      };
    }),
  );

  if (projectDirs.length === 0) {
    return services
      .filter((p) => p.processes > 0 || p.cpuPercent > 0 || p.memBytes > 0)
      .sort((a, b) => b.cpuPercent - a.cpuPercent || b.memBytes - a.memBytes)
      .slice(0, 16);
  }

  const buckets = new Map<string, ProjectUsage & { children: ProjectUsage[] }>();
  projectDirs.forEach((dir) => {
    buckets.set(dir.name, {
      name: dir.name,
      path: dir.path,
      cpuPercent: 0,
      memBytes: 0,
      memPercent: 0,
      diskBytes: dir.diskBytes,
      processes: 0,
      status: "idle",
      children: [],
    });
  });

  services.forEach((service) => {
    const container = containersByName.get(service.name);
    const projectName = resolveProjectName(service, projectDirs, container);
    const bucket = projectName ? buckets.get(projectName) : undefined;
    if (!bucket) return;
    const child: ProjectUsage = {
      name: service.name,
      path: `service:${service.name}`,
      cpuPercent: service.cpuPercent,
      memBytes: service.memBytes,
      memPercent: service.memPercent,
      diskBytes: service.diskBytes,
      processes: service.processes,
      status: service.status,
    };
    bucket.children.push(child);
    bucket.cpuPercent = round2(bucket.cpuPercent + service.cpuPercent);
    bucket.memBytes += service.memBytes;
    bucket.processes += service.processes;
  });

  return Array.from(buckets.values())
    .map((project) => {
      project.memPercent = round2((project.memBytes / ramTotal) * 100);
      project.status = project.cpuPercent >= 80 ? "warn" : project.cpuPercent < 0.1 ? "idle" : "running";
      project.children.sort((a, b) => b.cpuPercent - a.cpuPercent || b.memBytes - a.memBytes);
      return project.children.length ? project : { ...project, children: undefined };
    })
    .sort((a, b) => b.cpuPercent - a.cpuPercent || b.memBytes - a.memBytes || a.name.localeCompare(b.name));
}

function synthProject(name: string, i: number, now: number): ProjectUsage {
  const h = hashStr(name);
  const cpu = clamp(3 + (h % 22) + 9 * Math.sin(now / 25 + i), 0.1, 100);
  const memBytes = clamp(
    1.2e8 + (h % 40) * 4.2e7 + 1.8e8 * Math.abs(Math.sin(now / 40 + i)),
    4e7,
    RAM_TOTAL_BYTES * 0.4,
  );
  const diskBytes = ((h % 90) + 6) * 1024 * 1024 * (3 + (h % 28));
  const processes = 1 + (h % 8);
  const status: ProjectUsage["status"] = cpu >= 80 ? "warn" : cpu < 1.5 ? "idle" : "running";

  return {
    name,
    path: `${PROJECTS_ROOT}/${name}`,
    cpuPercent: round2(cpu),
    memBytes: Math.round(memBytes),
    memPercent: round2((memBytes / RAM_TOTAL_BYTES) * 100),
    diskBytes: Math.round(diskBytes),
    processes,
    status,
  };
}

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toInt(v: string | undefined): number {
  const n = parseInt(v ?? "0", 10);
  return Number.isFinite(n) ? n : 0;
}

const CHARTS_PATH = "/api/v1/charts";
const CHARTS_SHARE_MS = 40;
const PENDING_CHARTS = Symbol.for("violet.agent.pendingCharts");
type ChartRequests = {
  [PENDING_CHARTS]?: { response: Promise<AgentChartsResponse>; shareUntil: number };
};

async function getLiveCharts(): Promise<AgentChartsResponse> {
  // Next.js routes can load separate copies of this module in one process.
  const requests = globalThis as ChartRequests;
  const pending = requests[PENDING_CHARTS];
  const started = performance.now();
  if (pending) {
    const waitMs = pending.shareUntil - started;
    if (waitMs <= 0) return liveFetch<AgentChartsResponse>(CHARTS_PATH);

    // A slow or failed shared read gives each caller time for its own attempt.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), waitMs);
    });
    const shared = await Promise.race([pending.response.catch(() => undefined), wait]).finally(() => {
      clearTimeout(timer);
    });
    if (shared !== undefined) return shared;
    const remaining = Math.max(1, LIVE_TIMEOUT_MS - (performance.now() - started));
    return liveFetch<AgentChartsResponse>(CHARTS_PATH, remaining);
  }

  // Share only the active fetch and JSON parse. The next poll reads fresh data.
  const request = liveFetch<AgentChartsResponse>(CHARTS_PATH).finally(() => {
    requests[PENDING_CHARTS] = undefined;
  });
  requests[PENDING_CHARTS] = { response: request, shareUntil: started + CHARTS_SHARE_MS };
  return request;
}

async function resolveLiveChart(chart: string): Promise<string> {
  if (chart !== "disk_space._") return chart;
  const charts = await getLiveCharts();
  const diskCharts = Object.keys(charts.charts)
    .filter((id) => charts.charts[id]?.context === "disk.space" || id.startsWith("disk_space."))
    .sort((a, b) => {
      if (a === "disk_space./") return -1;
      if (b === "disk_space./") return 1;
      return mountFromDiskSpaceChart(a).localeCompare(mountFromDiskSpaceChart(b));
    });
  return diskCharts[0] ?? chart;
}

async function fetchLiveMetric(chart: string, afterSec: number, points: number): Promise<AgentDataResponse> {
  const qs = new URLSearchParams({
    chart,
    after: String(afterSec),
    points: String(points),
    group: "average",
    format: "json",
    options: "jsonwrap|nonzero",
  });
  return liveFetch<AgentDataResponse>(`/api/v1/data?${qs.toString()}`);
}

function emptyMetric(id: string): AgentDataResponse {
  return {
    api: 1,
    id,
    name: id,
    update_every: 1,
    view_update_every: 1,
    units: "",
    after: 0,
    before: 0,
    dimension_names: [],
    dimension_ids: [],
    latest_values: [],
    view_latest_values: [],
    dimensions: 0,
    points: 0,
    format: "json",
    result: { labels: ["time"], data: [] },
    min: 0,
    max: 0,
  };
}

function mountFromDiskSpaceChart(chart: string): string {
  const raw = chart.slice("disk_space.".length);
  if (!raw || raw === "_") return "/";
  return raw;
}

function decodeCgroupName(key: string): string {
  return key;
}

function sumValues(values: Record<string, number>, keys: string[]): number {
  return keys.reduce((sum, key) => sum + (Number.isFinite(values[key]) ? values[key] : 0), 0);
}

function getProjectDirs(): ProjectDir[] {
  const now = Date.now();
  if (projectDirCache && now - projectDirCache.at < PROJECT_DIR_CACHE_MS) return projectDirCache.dirs;
  let dirs: ProjectDir[] = [];
  try {
    dirs = readdirSync(PROJECTS_ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "homebrew" && d.name !== "lost+found")
      .map((d) => {
        const path = `${PROJECTS_ROOT}/${d.name}`;
        return { name: d.name, path: displayProjectPath(path), diskBytes: directorySize(path) };
      });
  } catch {
    dirs = [];
  }
  projectDirCache = { at: now, dirs };
  return dirs;
}

function directorySize(root: string): number {
  let total = 0;
  const stack = [root];
  let seen = 0;
  while (stack.length && seen < 20_000) {
    const current = stack.pop()!;
    seen += 1;
    try {
      const stat = statSync(current);
      if (stat.isFile()) {
        total += stat.size;
      } else if (stat.isDirectory()) {
        for (const entry of readdirSync(current, { withFileTypes: true })) {
          if (entry.name === "node_modules" || entry.name === ".git") continue;
          stack.push(`${current}/${entry.name}`);
        }
      }
    } catch {
      /* unreadable files should not hide the project */
    }
  }
  return total;
}

async function getDockerContainers(): Promise<DockerContainer[]> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (containers: DockerContainer[]) => {
      if (settled) return;
      settled = true;
      resolve(containers);
    };

    const req = httpRequest(
      { socketPath: DOCKER_SOCKET, path: "/containers/json?all=0", method: "GET", timeout: 1200 },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on("end", () => {
          try {
            done(JSON.parse(Buffer.concat(chunks).toString("utf8")) as DockerContainer[]);
          } catch {
            done([]);
          }
        });
      },
    );
    req.on("error", () => done([]));
    req.on("timeout", () => {
      req.destroy();
      done([]);
    });
    req.end();
  });
}

function resolveProjectName(
  service: ServiceUsage,
  projectDirs: ProjectDir[],
  container?: DockerContainer,
): string | undefined {
  const labels = container?.Labels ?? {};
  const workdir = labels["com.docker.compose.project.working_dir"];
  const fromWorkdir = projectNameFromOptPath(workdir);
  if (fromWorkdir && projectDirs.some((d) => d.name === fromWorkdir)) return fromWorkdir;

  const composeProject = labels["com.docker.compose.project"];
  const matchedComposeProject = matchProjectToken(composeProject, projectDirs);
  if (matchedComposeProject) return matchedComposeProject.name;

  const matchedService = matchProjectToken(service.name, projectDirs);
  if (matchedService) return matchedService.name;

  const imageToken = service.image?.split(/[/:]/)[0];
  const matchedImage = matchProjectToken(imageToken, projectDirs);
  return matchedImage?.name;
}

function projectNameFromOptPath(path: string | undefined): string | undefined {
  if (!path) return undefined;
  const marker = "/opt/";
  const index = path.indexOf(marker);
  if (index === -1) return undefined;
  return path.slice(index + marker.length).split("/")[0] || undefined;
}

function matchProjectToken(token: string | undefined, projectDirs: ProjectDir[]): ProjectDir | undefined {
  if (!token) return undefined;
  const normalized = normalizeKey(token);
  return [...projectDirs]
    .sort((a, b) => normalizeKey(b.name).length - normalizeKey(a.name).length)
    .find((dir) => {
      const project = normalizeKey(dir.name);
      return normalized === project || normalized.startsWith(project) || project.startsWith(normalized);
    });
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function displayProjectPath(path: string): string {
  return path.startsWith("/host/opt/") ? path.replace("/host/opt/", "/opt/") : path;
}
