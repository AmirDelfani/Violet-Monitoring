"use client";

import { AnimatePresence, motion } from "motion/react";
import { Activity, AlertTriangle, CheckCircle2, Flame, HardDrive } from "lucide-react";
import type { Alert } from "@/lib/alerts";
import { cn } from "@/lib/cn";

export function AlertsBar({ alerts }: { alerts: Alert[] }) {
  const crit = alerts.filter((a) => a.level === "crit").length;
  const warn = alerts.filter((a) => a.level === "warn").length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="panel flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5"
    >
      <div className="flex items-center gap-2 text-sm">
        {alerts.length === 0 ? (
          <>
            <CheckCircle2 size={16} className="text-ok" />
            <span className="text-muted">All systems nominal</span>
          </>
        ) : (
          <span className="flex items-center gap-2 font-medium">
            {crit > 0 && (
              <span className="flex items-center gap-1 text-crit">
                <Flame size={15} /> {crit} critical
              </span>
            )}
            {warn > 0 && (
              <span className="flex items-center gap-1 text-warn">
                <AlertTriangle size={15} /> {warn} warning{warn > 1 ? "s" : ""}
              </span>
            )}
          </span>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <AnimatePresence mode="popLayout">
          {alerts.map((a) => (
            <motion.span
              key={a.id}
              layout
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ type: "spring", stiffness: 400, damping: 28 }}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
                a.level === "crit"
                  ? "border-crit/30 bg-crit/10 text-crit"
                  : "border-warn/30 bg-warn/10 text-warn",
              )}
              title={a.message}
            >
              {a.reason === "anomaly" && <Activity size={12} className="shrink-0" />}
              {a.reason === "smart" && <HardDrive size={12} className="shrink-0" />}
              <span className="font-medium">{a.label}</span>
              <span className="font-mono tabular-nums opacity-90">{a.valueText}</span>
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
