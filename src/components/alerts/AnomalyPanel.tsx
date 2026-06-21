"use client";

import { Area, Line, ComposedChart, ResponsiveContainer, YAxis } from "recharts";
import type { HistoryPoint } from "@/lib/watch/types";
import { cn } from "@/lib/cn";

interface Props {
  label: string;
  unit: string;
  history: HistoryPoint[];
  z: number;
  last: number;
}

/**
 * Sparkline of a signal's recent values against its learned EWMA mean ± band.
 * The shaded band is the "normal" envelope; a line poking out of it is the
 * visual of an anomaly. z-score badge gives the numeric read.
 */
export function AnomalyPanel({ label, unit, history, z, last }: Props) {
  // Build band envelope data: upper/lower around mean.
  const data = history.map((h) => ({
    t: h.t,
    value: h.value,
    upper: h.mean + h.band,
    lower: Math.max(0, h.mean - h.band),
    mean: h.mean,
  }));

  const az = Math.abs(z);
  const tone = az >= 5 ? "crit" : az >= 3.5 ? "warn" : "ok";

  return (
    <div className="rounded-xl border border-border bg-bg-soft/40 p-3">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-medium text-content">{label}</span>
        <span className="flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-muted">
            {last.toLocaleString()} {unit}
          </span>
          <span
            className={cn(
              "rounded px-1.5 py-0.5 font-mono text-[10px]",
              tone === "crit"
                ? "bg-crit/15 text-crit"
                : tone === "warn"
                  ? "bg-warn/15 text-warn"
                  : "bg-surface-2 text-faint",
            )}
          >
            z={z.toFixed(1)}
          </span>
        </span>
      </div>
      <ResponsiveContainer width="100%" height={56}>
        <ComposedChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <YAxis hide domain={["dataMin", "dataMax"]} />
          {/* band: upper area down to lower via two stacked areas trick */}
          <Area
            type="monotone"
            dataKey="upper"
            stroke="none"
            fill="var(--accent)"
            fillOpacity={0.10}
            isAnimationActive={false}
            dot={false}
          />
          <Area
            type="monotone"
            dataKey="lower"
            stroke="none"
            fill="var(--bg-soft)"
            fillOpacity={1}
            isAnimationActive={false}
            dot={false}
          />
          <Line
            type="monotone"
            dataKey="mean"
            stroke="var(--muted)"
            strokeWidth={1}
            strokeDasharray="3 3"
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke={tone === "crit" ? "var(--crit)" : tone === "warn" ? "var(--warn)" : "var(--accent)"}
            strokeWidth={1.75}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
