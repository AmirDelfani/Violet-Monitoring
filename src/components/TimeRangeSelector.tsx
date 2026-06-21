"use client";

import { motion } from "motion/react";
import { TIME_RANGES, type TimeRange } from "@/lib/metrics";
import { cn } from "@/lib/cn";

interface Props {
  value: TimeRange;
  onChange: (r: TimeRange) => void;
}

export function TimeRangeSelector({ value, onChange }: Props) {
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-border bg-bg-soft/60 p-0.5">
      {TIME_RANGES.map((r) => {
        const active = r.id === value.id;
        return (
          <button
            key={r.id}
            onClick={() => onChange(r)}
            className={cn(
              "relative rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              active ? "text-bg" : "text-muted hover:text-content",
            )}
          >
            {active && (
              <motion.span
                layoutId="range-pill"
                className="absolute inset-0 rounded-md bg-accent"
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
              />
            )}
            <span className="relative z-10">{r.label}</span>
          </button>
        );
      })}
    </div>
  );
}
