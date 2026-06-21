"use client";

import { Cpu, MemoryStick, HardDrive, Gauge } from "lucide-react";
import { StatCard } from "./StatCard";
import { useMetric } from "@/lib/hooks";
import { METRICS, COLORS, type TimeRange } from "@/lib/metrics";
import { formatBytes, sumDims } from "@/lib/format";
import type { NodeInfo } from "@/lib/agent/types";

interface Props {
  range: TimeRange;
  info?: NodeInfo;
}

export function StatsRow({ range, info }: Props) {
  const cpu = useMetric(METRICS.cpu.chart, range);
  const ram = useMetric(METRICS.ram.chart, range);
  const load = useMetric(METRICS.load.chart, range);
  const disk = useMetric(METRICS.disk.chart, range);

  const cpuBusy = cpu.series
    ? Math.min(100, sumDims(cpu.series.latest, METRICS.cpu.dimensions.map((d) => d.id)))
    : 0;

  const ramTotalMiB = info ? info.ramTotalBytes / 1048576 : 0;
  const ramUsedMiB = ram.series?.latest.used ?? 0;
  const ramPct = ramTotalMiB ? (ramUsedMiB / ramTotalMiB) * 100 : 0;

  const diskUsed = disk.series?.latest.used ?? 0;
  const diskAvail = disk.series?.latest.avail ?? 0;
  const diskReserved = disk.series?.latest.reserved_for_root ?? disk.series?.latest["reserved for root"] ?? 0;
  const diskTotal = diskUsed + diskAvail + diskReserved;
  const diskPct = diskTotal ? (diskUsed / diskTotal) * 100 : 0;

  const load1 = load.series?.latest.load1 ?? 0;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="CPU Load"
        icon={<Cpu size={15} />}
        value={cpuBusy}
        unit="%"
        accent={COLORS.cyan}
        gaugePercent={cpuBusy}
        subtitle={info ? `${info.cores} cores` : undefined}
        delay={0.02}
      />
      <StatCard
        title="Memory"
        icon={<MemoryStick size={15} />}
        value={ramPct}
        unit="%"
        accent={COLORS.violet}
        gaugePercent={ramPct}
        subtitle={
          ramUsedMiB
            ? `${formatBytes(ramUsedMiB * 1048576, 1)} / ${formatBytes(info?.ramTotalBytes ?? 0, 0)}`
            : undefined
        }
        delay={0.06}
      />
      <StatCard
        title="Disk"
        icon={<HardDrive size={15} />}
        value={diskPct}
        unit="%"
        accent={COLORS.emerald}
        gaugePercent={diskPct}
        subtitle={
          diskUsed
            ? `${formatBytes(diskUsed * 1073741824, 0)} / ${formatBytes(info?.diskTotalBytes ?? 0, 0)}`
            : undefined
        }
        delay={0.1}
      />
      <StatCard
        title="Load (1m)"
        icon={<Gauge size={15} />}
        value={load1}
        digits={2}
        accent={COLORS.amber}
        spark={load.series ? { data: load.series.points, dataKey: "load1" } : undefined}
        subtitle="system load average"
        delay={0.14}
      />
    </div>
  );
}
