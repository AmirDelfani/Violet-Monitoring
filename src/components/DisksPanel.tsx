"use client";

import { HardDrive, ArrowDown, ArrowUp, ShieldAlert, ShieldCheck } from "lucide-react";
import { motion } from "motion/react";
import { ResourcePanel } from "./ResourcePanel";
import { ChartSkeleton } from "./ChartSkeleton";
import { useDisks, useSmart } from "@/lib/hooks";
import { THRESHOLDS } from "@/lib/metrics";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/cn";

function usageColor(pct: number): string {
  if (pct >= THRESHOLDS.disk.crit) return "var(--crit)";
  if (pct >= THRESHOLDS.disk.warn) return "var(--warn)";
  return "var(--ok)";
}

export function DisksPanel({ delay = 0 }: { delay?: number }) {
  const { disks, error, isLoading } = useDisks();
  const { drives } = useSmart();

  return (
    <ResourcePanel title="Storage" icon={<HardDrive size={16} />} delay={delay}>
      {drives && drives.length > 0 && (
        <div className="mb-4 space-y-1.5">
          {drives.map((d) => (
            <div
              key={d.device}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs",
                d.level === "crit"
                  ? "border-crit/30 bg-crit/5 text-crit"
                  : d.level === "warn"
                    ? "border-warn/30 bg-warn/5 text-warn"
                    : "border-border bg-bg-soft/40 text-muted",
              )}
            >
              {d.level === "ok" ? (
                <ShieldCheck size={13} className="shrink-0" />
              ) : (
                <ShieldAlert size={13} className="shrink-0" />
              )}
              <span className="font-mono">{d.device}</span>
              <span className="truncate">{d.model}</span>
              <span className="ml-auto shrink-0">{d.message}</span>
            </div>
          ))}
        </div>
      )}
      {error ? (
        <ChartSkeleton height={180} />
      ) : isLoading && !disks ? (
        <ChartSkeleton height={180} />
      ) : !disks?.length ? (
        <div className="flex h-[180px] items-center justify-center text-sm text-faint">
          No disks reported by the agent.
        </div>
      ) : (
        <div className="space-y-4">
          {disks.map((d) => {
            const pct = (d.usedBytes / d.totalBytes) * 100;
            const color = usageColor(pct);
            return (
              <div key={d.mount}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-mono text-sm text-content">{d.mount}</span>
                    <span className="rounded border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-faint">
                      {d.fs}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                    {formatBytes(d.usedBytes, 0)} / {formatBytes(d.totalBytes, 0)}
                  </span>
                </div>
                <div className="relative h-2 overflow-hidden rounded-full bg-surface-2">
                  <motion.div
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{ background: color }}
                    initial={false}
                    animate={{ width: `${Math.min(100, pct)}%` }}
                    transition={{ type: "spring", stiffness: 120, damping: 22 }}
                  />
                </div>
                <div className="mt-1.5 flex items-center gap-4 text-[11px] text-faint">
                  <span className="font-mono tabular-nums" style={{ color }}>
                    {pct.toFixed(0)}% used
                  </span>
                  <span className="flex items-center gap-1">
                    <ArrowDown size={11} className="text-blue-400" />
                    <span className="font-mono tabular-nums">{d.readKiBs} KiB/s</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <ArrowUp size={11} className="text-amber-400" />
                    <span className="font-mono tabular-nums">{d.writeKiBs} KiB/s</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ResourcePanel>
  );
}
