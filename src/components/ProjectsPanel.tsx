"use client";

import { useState } from "react";
import { Boxes, ChevronDown } from "lucide-react";
import { motion } from "motion/react";
import { ResourcePanel } from "./ResourcePanel";
import { ChartSkeleton } from "./ChartSkeleton";
import { useProjects } from "@/lib/hooks";
import { formatBytes } from "@/lib/format";
import type { ProjectStatus, ProjectUsage } from "@/lib/agent/types";
import { cn } from "@/lib/cn";

function barColor(pct: number): string {
  if (pct >= 80) return "var(--crit)";
  if (pct >= 50) return "var(--warn)";
  return "var(--accent)";
}

const STATUS: Record<ProjectStatus, { label: string; cls: string; dot: string }> = {
  running: { label: "running", cls: "text-ok", dot: "var(--ok)" },
  warn: { label: "high load", cls: "text-warn", dot: "var(--warn)" },
  idle: { label: "idle", cls: "text-faint", dot: "var(--faint)" },
};

function Bar({ pct, label }: { pct: number; label: string }) {
  const color = barColor(pct);
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
        <motion.div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ background: color }}
          initial={false}
          animate={{ width: `${Math.min(100, pct)}%` }}
          transition={{ type: "spring", stiffness: 120, damping: 22 }}
        />
      </div>
      <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-muted">{label}</span>
    </div>
  );
}

export function ProjectsPanel({ delay = 0 }: { delay?: number }) {
  const { projects, error, isLoading } = useProjects();
  const [openProjects, setOpenProjects] = useState<Set<string>>(() => new Set());
  const rows = flattenProjects(projects ?? [], openProjects);

  const toggleProject = (key: string) => {
    setOpenProjects((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <ResourcePanel title="Projects" icon={<Boxes size={16} />} delay={delay}>
      {error ? (
        <ChartSkeleton height={220} />
      ) : isLoading && !projects ? (
        <ChartSkeleton height={220} />
      ) : !projects?.length ? (
        <div className="flex h-[200px] flex-col items-center justify-center gap-1 text-center text-sm text-faint">
          <span>No per-project data.</span>
          <span className="max-w-sm text-xs">
            Per-project attribution needs the agent configured for your /opt projects (see DEPLOYMENT.md).
          </span>
        </div>
      ) : (
        <div className="overflow-x-auto">
          {/* header — min width so columns scroll (not crush) on narrow screens */}
          <div className="grid min-w-[34rem] grid-cols-[1.4fr_1.2fr_1.2fr_auto_auto] items-center gap-4 border-b border-border pb-2 text-[11px] font-medium uppercase tracking-wide text-faint">
            <span>Project</span>
            <span>CPU</span>
            <span>Memory</span>
            <span className="text-right">Disk</span>
            <span className="text-right">Procs</span>
          </div>

          <div className="min-w-[34rem] divide-y divide-border/60">
            {rows.map(({ project: p, depth, childCount, open }, i) => {
              const st = STATUS[p.status];
              const isChild = depth > 0;
              const hasChildren = childCount > 0;
              return (
                <motion.div
                  key={`${p.path}:${p.name}`}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.3, delay: Math.min(i * 0.03, 0.3) }}
                  className={cn(
                    "grid grid-cols-[1.4fr_1.2fr_1.2fr_auto_auto] items-center gap-4 py-2.5",
                    isChild && "bg-bg-soft/20",
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isChild && <span className="ml-3 h-5 w-px shrink-0 bg-border" />}
                    {hasChildren && !isChild ? (
                      <button
                        type="button"
                        onClick={() => toggleProject(p.path)}
                        aria-expanded={open}
                        className="group flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 pr-1 text-left transition-colors hover:bg-surface-2/60"
                      >
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ background: st.dot, boxShadow: `0 0 6px ${st.dot}` }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-content">{p.name}</span>
                          <span className={cn("block truncate font-mono text-[10px]", st.cls)}>
                            {childCount} services
                          </span>
                        </span>
                        <ChevronDown size={14} className={cn("shrink-0 text-muted transition-transform", open && "rotate-180")} />
                      </button>
                    ) : (
                      <>
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ background: st.dot, boxShadow: `0 0 6px ${st.dot}` }}
                        />
                        <div className="min-w-0">
                          <div className={cn("truncate text-sm text-content", !isChild && "font-medium")}>{p.name}</div>
                          <div className={cn("truncate font-mono text-[10px]", st.cls)}>{st.label}</div>
                        </div>
                      </>
                    )}
                  </div>
                  <Bar pct={p.cpuPercent} label={`${p.cpuPercent.toFixed(0)}%`} />
                  <Bar pct={p.memPercent} label={formatBytes(p.memBytes, 0)} />
                  <span className="text-right font-mono text-xs tabular-nums text-muted">
                    {isChild ? "-" : formatBytes(p.diskBytes, 1)}
                  </span>
                  <span className="text-right font-mono text-xs tabular-nums text-faint">{p.processes}</span>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}
    </ResourcePanel>
  );
}

function flattenProjects(projects: ProjectUsage[], openProjects: Set<string>) {
  return projects.flatMap((project) => {
    const childCount = project.children?.length ?? 0;
    const open = childCount > 0 && openProjects.has(project.path);
    return [
      { project, depth: 0, childCount, open },
      ...(open
        ? (project.children ?? []).map((child) => ({
            project: child,
            depth: 1,
            childCount: 0,
            open: false,
          }))
        : []),
    ];
  });
}
