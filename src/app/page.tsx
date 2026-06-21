"use client";

import { Cpu, HardDrive, MemoryStick, Network, Gauge } from "lucide-react";
import { StatsRow } from "@/components/StatsRow";
import { ChartCard } from "@/components/ChartCard";
import { PerCorePanel } from "@/components/PerCorePanel";
import { DisksPanel } from "@/components/DisksPanel";
import { useNodeInfo } from "@/lib/hooks";
import { useRange } from "@/lib/range";
import { METRICS } from "@/lib/metrics";
import { formatBytes, formatRate } from "@/lib/format";

export default function OverviewPage() {
  const { range } = useRange();
  const { info } = useNodeInfo();

  return (
    <>
      <StatsRow range={range} info={info} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          metric={METRICS.cpu}
          range={range}
          icon={<Cpu size={16} />}
          type="area"
          stacked
          height={240}
          valueFormatter={(v) => `${v.toFixed(0)}`}
          legendFormatter={(v) => `${v.toFixed(1)}%`}
          delay={0.04}
          className="lg:col-span-2"
        />
        <PerCorePanel range={range} delay={0.08} />
        <ChartCard
          metric={METRICS.ram}
          range={range}
          icon={<MemoryStick size={16} />}
          type="area"
          stacked
          valueFormatter={(v) => formatBytes(v * 1048576, 0)}
          legendFormatter={(v) => formatBytes(v * 1048576, 1)}
          delay={0.12}
        />
        <ChartCard
          metric={METRICS.net}
          range={range}
          icon={<Network size={16} />}
          type="line"
          valueFormatter={(v) => formatRate(Math.abs(v), 0)}
          legendFormatter={(v) => formatRate(Math.abs(v), 1)}
          delay={0.16}
        />
        <ChartCard
          metric={METRICS.io}
          range={range}
          icon={<HardDrive size={16} />}
          type="area"
          valueFormatter={(v) => `${Math.abs(v).toFixed(0)}`}
          legendFormatter={(v) => `${Math.abs(v).toFixed(0)} KiB/s`}
          delay={0.2}
        />
        <ChartCard
          metric={METRICS.load}
          range={range}
          icon={<Gauge size={16} />}
          type="line"
          valueFormatter={(v) => v.toFixed(1)}
          legendFormatter={(v) => v.toFixed(2)}
          delay={0.24}
        />
        <DisksPanel delay={0.28} />
      </div>
    </>
  );
}
