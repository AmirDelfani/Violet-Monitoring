"use client";

import { Activity } from "lucide-react";
import { motion } from "motion/react";
import { useAlertState } from "@/lib/hooks";
import { cn } from "@/lib/cn";

/**
 * Per-panel pulsing badge bound to a signal. Shows when that signal currently
 * has an active alert; pulses crit/warn and reveals the z-score on hover.
 */
export function AnomalyBadge({ signal }: { signal: string }) {
  const { snapshot } = useAlertState();
  const alerts = (snapshot?.active ?? []).filter((a) => a.signal === signal);
  if (alerts.length === 0) return null;

  const crit = alerts.some((a) => a.level === "crit");
  const anomaly = alerts.find((a) => a.reason === "anomaly");
  const label = anomaly ? `anomaly z=${anomaly.z?.toFixed(1) ?? "?"}` : crit ? "critical" : "warning";

  return (
    <motion.span
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
        crit ? "border-crit/40 bg-crit/10 text-crit" : "border-warn/40 bg-warn/10 text-warn",
      )}
      title={alerts.map((a) => a.message).join("\n")}
    >
      <Activity size={11} style={{ animation: "pulse-ring 1.8s infinite" }} />
      {label}
    </motion.span>
  );
}
