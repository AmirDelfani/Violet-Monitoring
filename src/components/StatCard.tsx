"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { AnimatedNumber } from "./AnimatedNumber";
import { Sparkline } from "./Sparkline";
import { GaugeRing } from "./GaugeRing";
import type { MetricPoint } from "@/lib/agent/types";
import { EASE_OUT } from "@/lib/motion";

interface Props {
  title: string;
  icon?: ReactNode;
  value: number;
  digits?: number;
  unit?: string;
  accent?: string;
  subtitle?: string;
  /** Render a radial gauge (0–100) instead of a sparkline. */
  gaugePercent?: number;
  /** Sparkline data + key (ignored when gaugePercent is set). */
  spark?: { data: MetricPoint[]; dataKey: string };
  delay?: number;
}

export function StatCard({
  title,
  icon,
  value,
  digits = 1,
  unit,
  accent = "var(--accent)",
  subtitle,
  gaugePercent,
  spark,
  delay = 0,
}: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: EASE_OUT }}
      whileHover={{ y: -3 }}
      className="panel group relative overflow-hidden p-4 transition-colors hover:border-border-strong"
    >
      {/* hover glow tinted by the card accent */}
      <span
        className="pointer-events-none absolute -right-10 -top-10 size-28 rounded-full opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-30"
        style={{ background: accent }}
        aria-hidden
      />

      <div className="relative flex items-start justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-muted">
            {icon && <span style={{ color: accent }}>{icon}</span>}
            <span className="text-xs font-medium uppercase tracking-wide">{title}</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <AnimatedNumber
              value={value}
              digits={digits}
              className="font-mono text-3xl font-semibold tabular-nums text-content"
            />
            {unit && <span className="text-sm text-muted">{unit}</span>}
          </div>
          {subtitle && <p className="mt-1 truncate text-xs text-faint">{subtitle}</p>}
        </div>

        {gaugePercent != null && (
          <GaugeRing
            percent={gaugePercent}
            size={72}
            stroke={7}
            color={accent}
            label={`${Math.round(gaugePercent)}%`}
          />
        )}
      </div>

      {gaugePercent == null && spark && (
        <div className="relative mt-3 -mb-1">
          <Sparkline data={spark.data} dataKey={spark.dataKey} color={accent} height={44} />
        </div>
      )}

      <span
        className="pointer-events-none absolute inset-x-0 -bottom-px h-px"
        style={{ background: `linear-gradient(90deg, transparent, ${accent}, transparent)` }}
      />
    </motion.div>
  );
}
