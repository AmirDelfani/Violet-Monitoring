/**
 * Synthetic backend for the Violet agent.
 *
 * Emits responses in the Violet agent's `/api/v1/info` and
 * `/api/v1/data?...&format=json&options=jsonwrap` shape so the rest of the
 * pipeline (normalize → API route → hooks → UI) is identical whether data comes
 * from here or a real agent. The signals are smooth, bounded, and time-seeded so
 * the dashboard looks alive and consistent across polls.
 */

import type { DiskInfo, AgentDataResponse, AgentInfoResponse } from "./types";

const RAM_TOTAL = 17_179_869_184; // 16 GiB
const DISK_TOTAL = 494_332_366_848; // ~460 GiB
const CORES = 10;

export function mockInfo(): AgentInfoResponse {
  return {
    version: "v1.0.0-mock",
    mirrored_hosts: ["mock-node.local"],
    os_name: "macOS",
    os_id: "macOS",
    os_version: "26.5.1",
    kernel_name: "Darwin",
    kernel_version: "25.5.0",
    architecture: "arm64",
    cores_total: String(CORES),
    ram_total: String(RAM_TOTAL),
    total_disk_space: String(DISK_TOTAL),
    cpu_freq: "unknown",
    host_labels: { _system_cpu_model: "Apple M5 (mock)" },
  };
}

/** Deterministic pseudo-random in [0,1) seeded by an integer. */
function seeded(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Smooth value in [min,max] from layered sines + light seeded noise. */
function wave(
  tSec: number,
  opts: { base: number; amp: number; periods: number[]; noise?: number; min?: number; max?: number; phase?: number },
): number {
  const { base, amp, periods, noise = 0, min = 0, max = Infinity, phase = 0 } = opts;
  let v = base;
  for (const p of periods) v += (amp / periods.length) * Math.sin((2 * Math.PI * tSec) / p + phase);
  if (noise) v += (seeded(Math.floor(tSec)) - 0.5) * 2 * noise;
  return Math.min(max, Math.max(min, v));
}

interface DimSpec {
  id: string;
  fn: (tSec: number) => number;
}

const CHARTS: Record<string, { units: string; dims: DimSpec[] }> = {
  "system.cpu": {
    units: "percentage",
    dims: [
      { id: "user", fn: (t) => wave(t, { base: 22, amp: 16, periods: [37, 113], noise: 4, min: 1, max: 70, phase: 0.4 }) },
      { id: "system", fn: (t) => wave(t, { base: 11, amp: 7, periods: [29, 91], noise: 2.5, min: 0.5, max: 40 }) },
      { id: "nice", fn: (t) => wave(t, { base: 1.5, amp: 1.2, periods: [53], noise: 0.6, min: 0, max: 6 }) },
      { id: "iowait", fn: (t) => wave(t, { base: 2.5, amp: 2, periods: [19, 67], noise: 1.2, min: 0, max: 14, phase: 1.1 }) },
      { id: "softirq", fn: (t) => wave(t, { base: 1.2, amp: 1, periods: [23], noise: 0.5, min: 0, max: 5 }) },
    ],
  },
  "system.ram": {
    units: "MiB",
    dims: [
      { id: "used", fn: (t) => wave(t, { base: 8600, amp: 1400, periods: [220, 70], noise: 120, min: 4000, max: 14500 }) },
      { id: "cached", fn: (t) => wave(t, { base: 3200, amp: 700, periods: [180], noise: 80, min: 800, max: 6000, phase: 2 }) },
      { id: "buffers", fn: (t) => wave(t, { base: 600, amp: 200, periods: [140], noise: 40, min: 100, max: 1500 }) },
      {
        id: "free",
        fn: (t) =>
          (RAM_TOTAL / 1048576) -
          wave(t, { base: 8600, amp: 1400, periods: [220, 70], noise: 120, min: 4000, max: 14500 }) -
          wave(t, { base: 3200, amp: 700, periods: [180], noise: 80, min: 800, max: 6000, phase: 2 }) -
          wave(t, { base: 600, amp: 200, periods: [140], noise: 40, min: 100, max: 1500 }),
      },
    ],
  },
  "system.load": {
    units: "load",
    dims: [
      { id: "load1", fn: (t) => wave(t, { base: 2.6, amp: 1.8, periods: [41, 97], noise: 0.5, min: 0.1, max: 9 }) },
      { id: "load5", fn: (t) => wave(t, { base: 2.3, amp: 1.2, periods: [120], noise: 0.2, min: 0.1, max: 7 }) },
      { id: "load15", fn: (t) => wave(t, { base: 2.0, amp: 0.8, periods: [260], noise: 0.1, min: 0.1, max: 5 }) },
    ],
  },
  "system.net": {
    units: "kilobits/s",
    dims: [
      { id: "received", fn: (t) => wave(t, { base: 5200, amp: 4600, periods: [31, 83], noise: 900, min: 30, max: 22000 }) },
      { id: "sent", fn: (t) => -wave(t, { base: 2100, amp: 1900, periods: [27, 71], noise: 500, min: 20, max: 12000, phase: 0.8 }) },
    ],
  },
  "system.io": {
    units: "KiB/s",
    dims: [
      { id: "in", fn: (t) => wave(t, { base: 900, amp: 850, periods: [23, 61], noise: 220, min: 0, max: 6000 }) },
      { id: "out", fn: (t) => -wave(t, { base: 700, amp: 700, periods: [19, 47], noise: 180, min: 0, max: 5000, phase: 1.4 }) },
    ],
  },
  "disk_space._": {
    units: "GiB",
    dims: [
      { id: "used", fn: (t) => wave(t, { base: 148, amp: 3, periods: [600], noise: 0.4, min: 120, max: 180 }) },
      {
        id: "avail",
        fn: (t) => DISK_TOTAL / 1073741824 - wave(t, { base: 148, amp: 3, periods: [600], noise: 0.4, min: 120, max: 180 }),
      },
    ],
  },
};

// Per-core CPU utilization — one dimension per core, each phase-shifted so the
// cores look independent. Registered dynamically since CORES drives the count.
CHARTS["cpu.percore"] = {
  units: "percentage",
  dims: Array.from({ length: CORES }, (_, c) => ({
    id: `cpu${c}`,
    fn: (t: number) =>
      wave(t, {
        base: 18 + (c % 3) * 6,
        amp: 22,
        periods: [13 + c, 47 + c * 2, 101],
        noise: 6,
        min: 0,
        max: 100,
        phase: c * 0.7,
      }),
  })),
};

export function isMockChart(chart: string): boolean {
  return chart in CHARTS;
}

const DISKS: Array<{ mount: string; fs: string; totalGiB: number; usedBase: number }> = [
  { mount: "/", fs: "apfs", totalGiB: 460, usedBase: 148 },
  { mount: "/System/Volumes/Data", fs: "apfs", totalGiB: 460, usedBase: 121 },
  { mount: "/Volumes/Backup", fs: "exfat", totalGiB: 2000, usedBase: 1726 },
];

export function mockDisks(nowSec?: number): DiskInfo[] {
  const t = nowSec ?? Math.floor(Date.now() / 1000);
  return DISKS.map((d, i) => {
    const used = d.usedBase + wave(t, { base: 0, amp: 2.5, periods: [400 + i * 60], noise: 0.5 });
    return {
      mount: d.mount,
      fs: d.fs,
      usedBytes: Math.round(used * 1073741824),
      totalBytes: Math.round(d.totalGiB * 1073741824),
      readKiBs: Math.round(wave(t, { base: 600, amp: 600, periods: [17 + i * 5, 53], noise: 200, min: 0, max: 5000, phase: i })),
      writeKiBs: Math.round(wave(t, { base: 400, amp: 450, periods: [23 + i * 4, 61], noise: 150, min: 0, max: 4000, phase: i + 1 })),
    };
  });
}

/**
 * Build a jsonwrap data response for `chart`.
 * @param afterSec relative seconds (negative) or absolute unix seconds
 * @param points   number of samples to return
 * @param nowSec   current unix seconds (injectable for testing)
 */
export function mockData(chart: string, afterSec: number, points: number, nowSec?: number): AgentDataResponse {
  const spec = CHARTS[chart];
  if (!spec) throw new Error(`mock: unknown chart "${chart}"`);

  const now = nowSec ?? Math.floor(Date.now() / 1000);
  const after = afterSec < 0 ? now + afterSec : afterSec;
  const span = Math.max(1, now - after);
  const step = span / Math.max(1, points - 1);

  const dims = spec.dims;
  // the Violet agent returns newest-first.
  const rows: number[][] = [];
  for (let i = points - 1; i >= 0; i--) {
    const t = Math.round(after + i * step);
    rows.push([t, ...dims.map((d) => round2(d.fn(t)))]);
  }

  const latest = dims.map((d) => round2(d.fn(now)));

  return {
    api: 1,
    id: chart,
    name: chart,
    update_every: 1,
    view_update_every: Math.max(1, Math.round(step)),
    units: spec.units,
    after,
    before: now,
    dimension_names: dims.map((d) => d.id),
    dimension_ids: dims.map((d) => d.id),
    latest_values: latest,
    view_latest_values: latest,
    dimensions: dims.length,
    points,
    format: "json",
    result: { labels: ["time", ...dims.map((d) => d.id)], data: rows },
    min: Math.min(...rows.flatMap((r) => r.slice(1))),
    max: Math.max(...rows.flatMap((r) => r.slice(1))),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
