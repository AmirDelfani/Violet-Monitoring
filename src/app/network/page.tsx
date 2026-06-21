"use client";

import { Network } from "lucide-react";
import { ChartCard } from "@/components/ChartCard";
import { useRange } from "@/lib/range";
import { METRICS } from "@/lib/metrics";
import { formatRate } from "@/lib/format";

export default function NetworkPage() {
  const { range } = useRange();
  return (
    <div className="grid grid-cols-1 gap-4">
      <ChartCard
        metric={METRICS.net}
        range={range}
        signal="net"
        icon={<Network size={16} />}
        type="line"
        height={340}
        valueFormatter={(v) => formatRate(Math.abs(v), 0)}
        legendFormatter={(v) => formatRate(Math.abs(v), 1)}
        delay={0.04}
      />
    </div>
  );
}
