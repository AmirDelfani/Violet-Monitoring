"use client";

import { MemoryStick } from "lucide-react";
import { ChartCard } from "@/components/ChartCard";
import { useRange } from "@/lib/range";
import { METRICS } from "@/lib/metrics";
import { formatBytes } from "@/lib/format";

export default function MemoryPage() {
  const { range } = useRange();
  return (
    <div className="grid grid-cols-1 gap-4">
      <ChartCard
        metric={METRICS.ram}
        range={range}
        signal="ram"
        icon={<MemoryStick size={16} />}
        type="area"
        stacked
        height={340}
        valueFormatter={(v) => formatBytes(v * 1048576, 0)}
        legendFormatter={(v) => formatBytes(v * 1048576, 1)}
        delay={0.04}
      />
    </div>
  );
}
