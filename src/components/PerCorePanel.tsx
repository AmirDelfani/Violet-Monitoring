"use client";

import { Cpu } from "lucide-react";
import { motion } from "motion/react";
import { ResourcePanel } from "./ResourcePanel";
import { ChartSkeleton, ErrorState } from "./ChartSkeleton";
import { useMetric } from "@/lib/hooks";
import { CPU_PERCORE_CHART, type TimeRange } from "@/lib/metrics";

function coreColor(v: number): string {
  if (v >= 85) return "var(--crit)";
  if (v >= 60) return "var(--warn)";
  return "var(--accent)";
}

export function PerCorePanel({ range, delay = 0 }: { range: TimeRange; delay?: number }) {
  const { series, error, isLoading } = useMetric(CPU_PERCORE_CHART, range);

  return (
    <ResourcePanel title="CPU cores" icon={<Cpu size={16} />} delay={delay}>
      {error ? (
        <ErrorState message={error.message} height={180} />
      ) : isLoading && !series ? (
        <ChartSkeleton height={180} />
      ) : (
        <div className="grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
          {series!.dimensions.map((core, i) => {
            const v = series!.latest[core] ?? 0;
            const color = coreColor(v);
            return (
              <div key={core} className="flex items-center gap-3">
                <span className="w-8 shrink-0 font-mono text-xs text-faint">
                  C{i}
                </span>
                <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <motion.div
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{ background: color, boxShadow: `0 0 8px ${color}66` }}
                    initial={false}
                    animate={{ width: `${Math.min(100, v)}%` }}
                    transition={{ type: "spring", stiffness: 120, damping: 20 }}
                  />
                </div>
                <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-muted">
                  {v.toFixed(0)}%
                </span>
              </div>
            );
          })}
        </div>
      )}
    </ResourcePanel>
  );
}
