"use client";

import { Activity, AlertTriangle, CheckCircle2, Flame, HardDrive, Gauge } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import type { ActiveAlert, AlertEvent } from "@/lib/watch/types";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/cn";

function reasonIcon(reason: string, level: string) {
  if (reason === "anomaly") return <Activity size={14} />;
  if (reason === "smart") return <HardDrive size={14} />;
  if (reason === "ttf") return <Gauge size={14} />;
  return level === "crit" ? <Flame size={14} /> : <AlertTriangle size={14} />;
}

function since(ms: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

export function ActiveIncidents({ active }: { active: ActiveAlert[] }) {
  if (active.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
        <CheckCircle2 size={28} className="text-ok" />
        <p className="text-sm text-muted">No active incidents — all signals within normal range.</p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <AnimatePresence mode="popLayout">
        {active.map((a) => (
          <motion.div
            key={a.key}
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={cn(
              "flex items-start gap-3 rounded-xl border p-3",
              a.level === "crit" ? "border-crit/30 bg-crit/5" : "border-warn/30 bg-warn/5",
            )}
          >
            <span className={cn("mt-0.5 shrink-0", a.level === "crit" ? "text-crit" : "text-warn")}>
              {reasonIcon(a.reason, a.level)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-content">{a.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-medium uppercase",
                    a.level === "crit" ? "bg-crit/15 text-crit" : "bg-warn/15 text-warn",
                  )}
                >
                  {a.reason}
                </span>
                {a.z != null && (
                  <span className="font-mono text-[10px] text-faint">z={a.z.toFixed(1)}</span>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-muted">{a.message}</p>
            </div>
            <div className="shrink-0 text-right">
              <div className="font-mono text-sm tabular-nums text-content">{a.valueText}</div>
              <div className="text-[10px] text-faint">{since(a.since)} ago</div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function EventTimeline({ events }: { events: AlertEvent[] }) {
  if (events.length === 0) {
    return <p className="py-6 text-center text-xs text-faint">No events yet.</p>;
  }
  return (
    <ol className="space-y-1.5">
      {events.map((e, i) => (
        <li key={`${e.key}-${e.at}-${i}`} className="flex items-center gap-2 text-xs">
          <span className="w-14 shrink-0 font-mono text-faint">{formatClock(e.at)}</span>
          <span
            className={cn(
              "rounded px-1.5 py-0.5 text-[10px] font-medium",
              e.type === "resolved"
                ? "bg-ok/15 text-ok"
                : e.level === "crit"
                  ? "bg-crit/15 text-crit"
                  : "bg-warn/15 text-warn",
            )}
          >
            {e.type}
          </span>
          <span className="truncate text-muted">{e.label} — {e.message}</span>
        </li>
      ))}
    </ol>
  );
}
