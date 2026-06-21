"use client";

import type { DimensionStyle } from "@/lib/metrics";

interface Props {
  dimensions: DimensionStyle[];
  latest?: Record<string, number>;
  formatter?: (v: number) => string;
}

export function Legend({ dimensions, latest, formatter }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {dimensions.map((d) => (
        <span key={d.id} className="flex items-center gap-1.5 text-xs">
          <span className="inline-block size-2 rounded-full" style={{ background: d.color }} />
          <span className="text-muted">{d.label}</span>
          {latest && (
            <span className="font-mono tabular-nums text-faint">
              {formatter ? formatter(latest[d.id] ?? 0) : (latest[d.id] ?? 0).toFixed(1)}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}
