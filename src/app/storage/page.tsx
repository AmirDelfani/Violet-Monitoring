"use client";

import { HardDrive } from "lucide-react";
import { ChartCard } from "@/components/ChartCard";
import { DisksPanel } from "@/components/DisksPanel";
import { useRange } from "@/lib/range";
import { METRICS } from "@/lib/metrics";

export default function StoragePage() {
  const { range } = useRange();
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <DisksPanel delay={0.04} />
      <ChartCard
        metric={METRICS.io}
        range={range}
        icon={<HardDrive size={16} />}
        type="area"
        height={260}
        valueFormatter={(v) => `${Math.abs(v).toFixed(0)}`}
        legendFormatter={(v) => `${Math.abs(v).toFixed(0)} KiB/s`}
        delay={0.08}
      />
      <ChartCard
        metric={METRICS.disk}
        range={range}
        icon={<HardDrive size={16} />}
        type="area"
        stacked
        height={260}
        valueFormatter={(v) => `${v.toFixed(0)}`}
        legendFormatter={(v) => `${v.toFixed(0)} GiB`}
        delay={0.12}
        className="lg:col-span-2"
      />
    </div>
  );
}
