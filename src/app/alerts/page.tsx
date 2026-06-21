"use client";

import { useState } from "react";
import { BellRing, History, Activity, FlaskConical, Loader2 } from "lucide-react";
import { ResourcePanel } from "@/components/ResourcePanel";
import { ActiveIncidents, EventTimeline } from "@/components/alerts/IncidentList";
import { AnomalyPanel } from "@/components/alerts/AnomalyPanel";
import { useAlertState, useNodeInfo } from "@/lib/hooks";
import { SIGNAL_META } from "@/lib/signal-meta";
import { cn } from "@/lib/cn";

const SIMULATIONS: { kind: string; label: string }[] = [
  { kind: "cpu-spike", label: "CPU spike" },
  { kind: "ram-leak", label: "Memory leak" },
  { kind: "load-storm", label: "Load storm" },
  { kind: "net-flood", label: "Network flood" },
  { kind: "io-storm", label: "Disk I/O storm" },
];

export default function AlertsPage() {
  const { snapshot } = useAlertState(3000);
  const { info } = useNodeInfo();
  const isMock = info?.source === "mock";
  const [busy, setBusy] = useState<string | null>(null);

  async function simulate(kind: string) {
    setBusy(kind);
    try {
      await fetch("/api/alerts/demo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind }),
      });
    } finally {
      setTimeout(() => setBusy(null), 600);
    }
  }

  const warmup = snapshot?.warmup;
  const disabled = snapshot && !snapshot.enabled;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {disabled && (
        <div className="lg:col-span-2 rounded-xl border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-warn">
          The server watcher is disabled (VIOLET_WATCHER=off). Alerts shown are computed client-side only.
        </div>
      )}

      {snapshot?.nodeStale && (
        <div className="lg:col-span-2 rounded-xl border border-crit/30 bg-crit/5 px-4 py-3 text-sm text-crit">
          The agent is unreachable — metrics are stale. Anomaly baselines are paused until it recovers.
        </div>
      )}

      <ResourcePanel
        title="Active incidents"
        icon={<BellRing size={16} />}
        delay={0.04}
        className="lg:col-span-2"
        headerRight={
          warmup && !warmup.done ? (
            <span className="text-[11px] text-faint">
              learning baselines… {warmup.progress}/{warmup.total}
            </span>
          ) : undefined
        }
      >
        <ActiveIncidents active={snapshot?.active ?? []} />
      </ResourcePanel>

      <ResourcePanel title="Signal baselines" icon={<Activity size={16} />} delay={0.08} className="lg:col-span-2">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Object.entries(SIGNAL_META).map(([id, meta]) => {
            const hist = snapshot?.history?.[id] ?? [];
            const base = snapshot?.baselines?.[id];
            return (
              <AnomalyPanel
                key={id}
                label={meta.label}
                unit={meta.unit}
                history={hist}
                z={base?.z ?? 0}
                last={base?.last ?? 0}
              />
            );
          })}
        </div>
      </ResourcePanel>

      <ResourcePanel title="Recent events" icon={<History size={16} />} delay={0.12}>
        <EventTimeline events={snapshot?.recent ?? []} />
      </ResourcePanel>

      <ResourcePanel title="Simulate an incident" icon={<FlaskConical size={16} />} delay={0.16}>
        {isMock ? (
          <>
            <p className="mb-3 text-xs text-faint">
              Inject a synthetic incident. It flows through the real detector — you&apos;ll see the chart
              spike, an anomaly fire, and (if configured) a notification dispatch. Auto-clears after ~90s.
            </p>
            <div className="flex flex-wrap gap-2">
              {SIMULATIONS.map((s) => (
                <button
                  key={s.kind}
                  onClick={() => simulate(s.kind)}
                  disabled={busy === s.kind}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium transition-colors",
                    "hover:border-accent/40 hover:bg-accent/10 hover:text-content text-muted",
                  )}
                >
                  {busy === s.kind ? <Loader2 size={13} className="animate-spin" /> : null}
                  {s.label}
                </button>
              ))}
              <button
                onClick={() => simulate("clear")}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-faint transition-colors hover:text-content"
              >
                Clear
              </button>
            </div>
          </>
        ) : (
          <p className="text-xs text-faint">
            Incident simulation is only available in mock mode (live metrics are never tampered with).
          </p>
        )}
      </ResourcePanel>
    </div>
  );
}
