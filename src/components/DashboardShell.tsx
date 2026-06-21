"use client";

import { useCallback, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { MotionConfig } from "motion/react";
import { SWRConfig } from "swr";
import { ShieldAlert, X } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { AlertsBar } from "./AlertsBar";
import { RangeProvider, useRange } from "@/lib/range";
import { useAlerts, useAlertState, useAuth, useNodeInfo } from "@/lib/hooks";
import { activeToAlerts } from "@/lib/alerts";

/** Shown when the panel has no access code set — it's reachable by anyone. */
function UnprotectedBanner() {
  const { auth } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  if (dismissed || !auth || auth.authEnabled) return null;
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-content">
      <ShieldAlert size={15} className="mt-0.5 shrink-0 text-warn" />
      <div className="min-w-0 flex-1">
        <span className="font-medium">This panel is unprotected.</span>{" "}
        <span className="text-muted">
          Anyone who can reach this address can view it. Set{" "}
          <span className="font-mono">VIOLET_AUTH_CODE</span> to require an access code.
        </span>
      </div>
      <button
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
        className="shrink-0 rounded p-0.5 text-faint transition-colors hover:text-content"
      >
        <X size={14} />
      </button>
    </div>
  );
}

function ShellInner({ children }: { children: ReactNode }) {
  const { range, setRange } = useRange();
  const { info } = useNodeInfo();
  const [navOpen, setNavOpen] = useState(false);
  const closeNav = useCallback(() => setNavOpen(false), []);
  // Authoritative: the server-side watcher (fires even with no tab open).
  const { snapshot } = useAlertState();
  // Fallback: client-side computation when the watcher is disabled/unavailable.
  const { alerts: clientAlerts } = useAlerts(range, info);
  const alerts =
    snapshot && snapshot.enabled ? activeToAlerts(snapshot.active) : clientAlerts;

  return (
    <div className="relative flex min-h-screen">
      <div className="bg-grid pointer-events-none fixed inset-0 -z-10" aria-hidden />
      <Sidebar mobileOpen={navOpen} onMobileClose={closeNav} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar info={info} range={range} onRangeChange={setRange} onMenuClick={() => setNavOpen(true)} />
        <main className="flex flex-1 flex-col gap-4 p-4 sm:p-6">
          <UnprotectedBanner />
          <AlertsBar alerts={alerts} />
          {children}
          <footer className="mt-2 flex items-center justify-between text-xs text-faint">
            <span>
              Backend:{" "}
              <span className="font-mono">{info?.source === "live" ? "Violet agent (live)" : "mock"}</span>
            </span>
            <span>Violet Monitoring</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  // The login page renders standalone — no sidebar, topbar, or data providers.
  if (pathname === "/login") return <>{children}</>;

  return (
    <SWRConfig
      value={{
        // Keep the backend light: don't poll hidden tabs, coalesce duplicate
        // requests, and back off (not hammer) a backend that's erroring.
        revalidateOnFocus: false,
        refreshWhenHidden: false,
        refreshWhenOffline: false,
        dedupingInterval: 1500,
        keepPreviousData: true,
        errorRetryCount: 4,
        errorRetryInterval: 10000,
      }}
    >
      <MotionConfig reducedMotion="user">
        <RangeProvider>
          <ShellInner>{children}</ShellInner>
        </RangeProvider>
      </MotionConfig>
    </SWRConfig>
  );
}
