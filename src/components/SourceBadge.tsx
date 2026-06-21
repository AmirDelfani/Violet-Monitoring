"use client";

import type { DataSource } from "@/lib/agent/types";
import { cn } from "@/lib/cn";

export function SourceBadge({ source }: { source: DataSource }) {
  const live = source === "live";
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
        live
          ? "border-ok/30 bg-ok/10 text-ok"
          : "border-warn/30 bg-warn/10 text-warn",
      )}
      title={live ? "Connected to the live Violet agent" : "Synthetic data — set VIOLET_AGENT_URL to connect a live agent"}
    >
      <span
        className={cn("inline-block size-1.5 rounded-full", live ? "bg-ok" : "bg-warn")}
        style={live ? { animation: "pulse-ring 1.8s infinite" } : undefined}
      />
      {live ? "LIVE" : "MOCK DATA"}
    </span>
  );
}
