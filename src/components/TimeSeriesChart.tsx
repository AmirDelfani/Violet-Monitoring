"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DimensionStyle } from "@/lib/metrics";
import type { MetricPoint } from "@/lib/agent/types";
import { formatAxisTime, formatClock } from "@/lib/format";

interface Props {
  data: MetricPoint[];
  dimensions: DimensionStyle[];
  type?: "area" | "line";
  stacked?: boolean;
  height?: number;
  unit?: string;
  valueFormatter?: (v: number) => string;
}

interface TooltipPayloadItem {
  dataKey: string;
  value: number;
  color: string;
}

function ChartTooltip({
  active,
  payload,
  label,
  dims,
  unit,
  valueFormatter,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: number;
  dims: DimensionStyle[];
  unit?: string;
  valueFormatter?: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
  const fmt = valueFormatter ?? ((v: number) => v.toFixed(1));
  return (
    <div className="rounded-lg border border-border-strong bg-bg-soft/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <div className="mb-1.5 font-mono text-faint">{label ? formatClock(label) : ""}</div>
      <div className="space-y-1">
        {payload.map((item) => {
          const dim = dims.find((d) => d.id === item.dataKey);
          return (
            <div key={item.dataKey} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5">
                <span className="inline-block size-2 rounded-full" style={{ background: item.color }} />
                <span className="text-muted">{dim?.label ?? item.dataKey}</span>
              </span>
              <span className="font-mono tabular-nums text-content">
                {fmt(item.value)}
                {unit ? ` ${unit}` : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TimeSeriesChart({
  data,
  dimensions,
  type = "area",
  stacked = false,
  height = 200,
  unit,
  valueFormatter,
}: Props) {
  const isArea = type === "area";
  const Chart = isArea ? AreaChart : LineChart;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <Chart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
        <defs>
          {dimensions.map((d) => (
            <linearGradient key={d.id} id={`grad-${d.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={d.color} stopOpacity={0.4} />
              <stop offset="100%" stopColor={d.color} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis
          dataKey="t"
          type="number"
          domain={["dataMin", "dataMax"]}
          scale="time"
          tickFormatter={formatAxisTime}
          tick={{ fill: "var(--faint)", fontSize: 11 }}
          stroke="var(--border)"
          minTickGap={40}
        />
        <YAxis
          tick={{ fill: "var(--faint)", fontSize: 11 }}
          stroke="var(--border)"
          width={48}
          tickFormatter={(v) => (valueFormatter ? valueFormatter(v) : String(v))}
        />
        <Tooltip
          content={<ChartTooltip dims={dimensions} unit={unit} valueFormatter={valueFormatter} />}
          cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }}
        />
        {dimensions.map((d) =>
          isArea ? (
            <Area
              key={d.id}
              type="monotone"
              dataKey={d.id}
              stackId={stacked ? "1" : undefined}
              stroke={d.color}
              strokeWidth={2}
              fill={`url(#grad-${d.id})`}
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 3, strokeWidth: 0 }}
            />
          ) : (
            <Line
              key={d.id}
              type="monotone"
              dataKey={d.id}
              stroke={d.color}
              strokeWidth={2}
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 3, strokeWidth: 0 }}
            />
          ),
        )}
      </Chart>
    </ResponsiveContainer>
  );
}
