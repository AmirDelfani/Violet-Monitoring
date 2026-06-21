"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Clock, Menu, Server } from "lucide-react";
import { TimeRangeSelector } from "./TimeRangeSelector";
import { SourceBadge } from "./SourceBadge";
import type { TimeRange } from "@/lib/metrics";
import type { NodeInfo } from "@/lib/agent/types";
import { formatBytes } from "@/lib/format";

interface Props {
  info?: NodeInfo;
  range: TimeRange;
  onRangeChange: (r: TimeRange) => void;
  onMenuClick: () => void;
}

const TITLES: Record<string, string> = {
  "/": "Resource Overview",
  "/cpu": "CPU",
  "/memory": "Memory",
  "/network": "Network",
  "/storage": "Storage",
  "/projects": "Projects",
  "/files": "Files",
  "/alerts": "Alerts & Anomalies",
  "/settings": "Settings",
};

export function TopBar({ info, range, onRangeChange, onMenuClick }: Props) {
  const pathname = usePathname();
  const title = TITLES[pathname] ?? "Overview";
  // The time-range selector only matters on the resource detail pages.
  const showRange = ["/cpu", "/memory", "/storage", "/network"].includes(pathname);
  const [now, setNow] = useState<string>("");

  useEffect(() => {
    const tick = () =>
      setNow(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className="sticky top-0 z-20 flex flex-col gap-3 border-b border-border bg-bg/70 px-4 py-3 backdrop-blur-md sm:px-6 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-3">
        {/* Hamburger — opens the nav drawer below lg, where the sidebar is hidden. */}
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open menu"
          className="-ml-1 grid size-9 shrink-0 place-items-center rounded-lg border border-border text-muted transition-colors hover:bg-surface-2 hover:text-content lg:hidden"
        >
          <Menu size={18} />
        </button>
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-content">{title}</h1>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
            <Server size={13} />
            <span className="font-mono">{info?.hostname ?? "connecting…"}</span>
            {info && (
              <span className="hidden text-faint sm:inline">
                · {info.cpuModel} · {info.cores} cores · {formatBytes(info.ramTotalBytes, 0)} RAM
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <Clock size={13} />
          <span className="font-mono tabular-nums">{now}</span>
        </span>
        {info && <SourceBadge source={info.source} />}
        {showRange && <TimeRangeSelector value={range} onChange={onRangeChange} />}
      </div>
    </header>
  );
}
