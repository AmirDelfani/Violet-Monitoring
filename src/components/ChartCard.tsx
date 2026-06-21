"use client";

import type { ReactNode } from "react";
import { ResourcePanel } from "./ResourcePanel";
import { Legend } from "./Legend";
import { TimeSeriesChart } from "./TimeSeriesChart";
import { ChartSkeleton, ErrorState } from "./ChartSkeleton";
import { AnomalyBadge } from "./AnomalyBadge";
import { useMetric } from "@/lib/hooks";
import type { MetricDef, TimeRange } from "@/lib/metrics";

interface Props {
  metric: MetricDef;
  range: TimeRange;
  icon?: ReactNode;
  type?: "area" | "line";
  stacked?: boolean;
  height?: number;
  valueFormatter?: (v: number) => string;
  legendFormatter?: (v: number) => string;
  delay?: number;
  className?: string;
  /** When set, shows a live anomaly badge for this watcher signal id. */
  signal?: string;
}

export function ChartCard({
  metric,
  range,
  icon,
  type = "area",
  stacked = false,
  height = 210,
  valueFormatter,
  legendFormatter,
  delay = 0,
  className,
  signal,
}: Props) {
  const { series, error, isLoading } = useMetric(metric.chart, range);

  return (
    <ResourcePanel
      title={metric.title}
      icon={icon}
      delay={delay}
      className={className}
      headerRight={
        <div className="flex items-center gap-3">
          {signal && <AnomalyBadge signal={signal} />}
          {series && (
            <Legend
              dimensions={metric.dimensions}
              latest={series.latest}
              formatter={legendFormatter ?? valueFormatter}
            />
          )}
        </div>
      }
    >
      {error ? (
        <ErrorState message={error.message} height={height} />
      ) : isLoading && !series ? (
        <ChartSkeleton height={height} />
      ) : (
        <TimeSeriesChart
          data={series!.points}
          dimensions={metric.dimensions}
          type={type}
          stacked={stacked}
          height={height}
          unit={metric.unit}
          valueFormatter={valueFormatter}
        />
      )}
    </ResourcePanel>
  );
}
