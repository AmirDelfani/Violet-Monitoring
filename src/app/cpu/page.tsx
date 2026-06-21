"use client";

import { Cpu } from "lucide-react";
import { ChartCard } from "@/components/ChartCard";
import { PerCorePanel } from "@/components/PerCorePanel";
import { useRange } from "@/lib/range";
import { METRICS } from "@/lib/metrics";

export default function CpuPage() {
  const { range } = useRange();
  return (
    <div className="grid grid-cols-1 gap-4">
      <ChartCard
        metric={METRICS.cpu}
        range={range}
        signal="cpu"
        icon={<Cpu size={16} />}
        type="area"
        stacked
        height={320}
        valueFormatter={(v) => `${v.toFixed(0)}`}
        legendFormatter={(v) => `${v.toFixed(1)}%`}
        delay={0.04}
      />
      <PerCorePanel range={range} delay={0.08} />
    </div>
  );
}
