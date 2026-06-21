"use client";

import { Area, AreaChart, ResponsiveContainer } from "recharts";
import type { MetricPoint } from "@/lib/agent/types";

interface Props {
  data: MetricPoint[];
  dataKey: string;
  color: string;
  height?: number;
}

export function Sparkline({ data, dataKey, color, height = 40 }: Props) {
  const gradId = `spark-${dataKey}-${color.replace("#", "")}`;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area
          type="monotone"
          dataKey={dataKey}
          stroke={color}
          strokeWidth={1.75}
          fill={`url(#${gradId})`}
          isAnimationActive={false}
          dot={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
