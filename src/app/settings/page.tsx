"use client";

import { motion } from "motion/react";
import { BellRing, Check, Moon, Palette, Server, SlidersHorizontal, Sun, Activity } from "lucide-react";
import { ResourcePanel } from "@/components/ResourcePanel";
import { NotificationsSettings } from "@/components/NotificationsSettings";
import { useTheme, ACCENTS, type ThemeMode } from "@/lib/theme";
import { useNodeInfo } from "@/lib/hooks";
import { THRESHOLDS, ANOMALY_PARAMS } from "@/lib/metrics";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/cn";

const MODES: { id: ThemeMode; label: string; icon: typeof Moon }[] = [
  { id: "dark", label: "Dark", icon: Moon },
  { id: "light", label: "Light", icon: Sun },
];

export default function SettingsPage() {
  const { mode, accent, setMode, setAccent } = useTheme();
  const { info } = useNodeInfo();

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Appearance — applies to the entire site */}
      <ResourcePanel title="Appearance" icon={<Palette size={16} />} delay={0.04}>
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-faint">Mode</p>
            <div className="inline-flex gap-1 rounded-lg border border-border bg-bg-soft/60 p-1">
              {MODES.map((m) => {
                const Icon = m.icon;
                const on = mode === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => setMode(m.id)}
                    className={cn(
                      "relative flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors",
                      on ? "text-bg" : "text-muted hover:text-content",
                    )}
                  >
                    {on && (
                      <motion.span
                        layoutId="mode-pill"
                        className="absolute inset-0 rounded-md bg-accent"
                        transition={{ type: "spring", stiffness: 380, damping: 30 }}
                      />
                    )}
                    <Icon size={14} className="relative z-10" />
                    <span className="relative z-10">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-faint">Accent color</p>
            <div className="flex flex-wrap gap-2.5">
              {ACCENTS.map((a) => {
                const on = accent === a.id;
                return (
                  <button
                    key={a.id}
                    onClick={() => setAccent(a.id)}
                    title={a.label}
                    className={cn(
                      "grid size-9 place-items-center rounded-full ring-2 ring-offset-2 ring-offset-bg-soft transition-all",
                      on ? "ring-content scale-105" : "ring-transparent hover:scale-105",
                    )}
                    style={{ background: a.swatch }}
                  >
                    {on && <Check size={16} className="text-black/80" />}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-faint">
              Changes apply instantly across the whole app and are saved to this browser.
            </p>
          </div>
        </div>
      </ResourcePanel>

      {/* Alert thresholds */}
      <ResourcePanel title="Alert thresholds" icon={<SlidersHorizontal size={16} />} delay={0.08}>
        <div className="space-y-2.5">
          {Object.entries(THRESHOLDS).map(([key, t]) => (
            <div key={key} className="flex items-center justify-between border-b border-border/60 py-1.5 last:border-0">
              <span className="text-sm capitalize text-muted">{key}</span>
              <span className="flex items-center gap-3 font-mono text-xs tabular-nums">
                <span className="text-warn">warn ≥ {t.warn}</span>
                <span className="text-crit">crit ≥ {t.crit}</span>
              </span>
            </div>
          ))}
          <p className="pt-1 text-xs text-faint">
            cpu / memory / disk are percentages; load is load-average per core.
          </p>
        </div>
      </ResourcePanel>

      {/* Notifications */}
      <ResourcePanel title="Notifications" icon={<BellRing size={16} />} delay={0.1} className="lg:col-span-2">
        <NotificationsSettings />
      </ResourcePanel>

      {/* Anomaly detection (read-only params) */}
      <ResourcePanel title="Anomaly detection" icon={<Activity size={16} />} delay={0.11} className="lg:col-span-2">
        <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-4">
          <Info label="Warn z-score" value={`≥ ${ANOMALY_PARAMS.zWarn}σ`} />
          <Info label="Critical z-score" value={`≥ ${ANOMALY_PARAMS.zCrit}σ`} />
          <Info label="Baseline half-life" value={ANOMALY_PARAMS.halfLifeLabel} />
          <Info label="Warmup" value={`${ANOMALY_PARAMS.warmupTicks} ticks`} />
        </div>
        <p className="mt-3 text-xs text-faint">
          Each signal learns its own normal range (EWMA); a reading that deviates beyond the z-score
          threshold raises an anomaly even without crossing a fixed limit. Tune via VIOLET_WATCH_* env vars.
        </p>
      </ResourcePanel>

      {/* About / node */}
      <ResourcePanel title="System" icon={<Server size={16} />} delay={0.12} className="lg:col-span-2">
        <dl className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-3">
          <Info label="Host" value={info?.hostname} />
          <Info label="OS" value={info ? `${info.os} ${info.osVersion}` : undefined} />
          <Info label="Kernel" value={info?.kernel} />
          <Info label="CPU" value={info?.cpuModel} />
          <Info label="Cores" value={info ? String(info.cores) : undefined} />
          <Info label="Arch" value={info?.architecture} />
          <Info label="RAM" value={info ? formatBytes(info.ramTotalBytes, 0) : undefined} />
          <Info label="Disk" value={info ? formatBytes(info.diskTotalBytes, 0) : undefined} />
          <Info label="Backend" value={info ? (info.source === "live" ? `Violet agent ${info.version}` : "Mock") : undefined} />
        </dl>
      </ResourcePanel>
    </div>
  );
}

function Info({ label, value }: { label: string; value?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="truncate font-mono text-content">{value ?? "—"}</dd>
    </div>
  );
}
