"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  BellRing,
  Boxes,
  ChevronDown,
  Cpu,
  FolderOpen,
  HardDrive,
  Layers,
  LayoutDashboard,
  LogOut,
  MemoryStick,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { springSnappy } from "@/lib/motion";
import { Logo } from "./Logo";
import { useAlertState, useAuth } from "@/lib/hooks";

const COLLAPSE_KEY = "violet-sidebar-collapsed";

const RESOURCES: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/cpu", label: "CPU", icon: Cpu },
  { href: "/memory", label: "Memory", icon: MemoryStick },
  { href: "/storage", label: "Storage", icon: HardDrive },
  { href: "/network", label: "Network", icon: Network },
];

function NavItem({
  href,
  label,
  icon: Icon,
  active,
  indent,
  badge,
  badgeCrit,
  rail,
  onNavigate,
  layoutId,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  indent?: boolean;
  badge?: number;
  badgeCrit?: boolean;
  /** Rail mode = icon only, centered (no label). Otherwise full labeled row. */
  rail?: boolean;
  onNavigate?: () => void;
  layoutId: string;
}) {
  const showBadge = typeof badge === "number" && badge > 0;
  return (
    <Link
      href={href}
      title={label}
      onClick={onNavigate}
      className={cn(
        "group relative flex items-center gap-3 rounded-lg py-2 text-sm transition-colors",
        rail ? "justify-center px-3" : indent ? "pl-9 pr-3" : "px-3",
        active ? "text-content" : "text-muted hover:bg-surface-2/60 hover:text-content",
      )}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          transition={springSnappy}
          className="absolute inset-0 rounded-lg border border-accent/20 bg-accent/12"
        />
      )}
      <span className="relative z-10 shrink-0">
        <Icon size={18} className={cn(active && "text-accent")} />
        {showBadge && rail && (
          <span
            className={cn(
              "absolute -right-1.5 -top-1.5 grid size-3.5 place-items-center rounded-full text-[9px] font-bold text-white",
              badgeCrit ? "bg-crit" : "bg-warn",
            )}
          >
            {badge > 9 ? "9+" : badge}
          </span>
        )}
      </span>
      {!rail && <span className="relative z-10">{label}</span>}
      {showBadge && !rail && (
        <span
          className={cn(
            "relative z-10 ml-auto min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold text-white",
            badgeCrit ? "bg-crit" : "bg-warn",
          )}
        >
          {badge}
        </span>
      )}
    </Link>
  );
}

/**
 * Shared nav body. `rail` = collapsed icon-only mode; otherwise the full labeled
 * layout with the Resources category. `onToggle`, when provided, renders the
 * collapse/expand control (desktop only — the drawer is always full).
 */
function SidebarBody({
  rail = false,
  onNavigate,
  onToggle,
  layoutPrefix,
}: {
  rail?: boolean;
  onNavigate?: () => void;
  onToggle?: () => void;
  layoutPrefix: string;
}) {
  const pathname = usePathname();
  const onResource = RESOURCES.some((r) => pathname === r.href);
  const [open, setOpen] = useState(false);
  const { snapshot } = useAlertState();
  const { auth } = useAuth();
  const active = snapshot?.active ?? [];
  const critCount = active.filter((a) => a.level === "crit").length;
  const alertCount = active.length;
  const layoutId = `${layoutPrefix}-nav-active`;

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* ignore — navigate to login regardless */
    }
    window.location.href = "/login";
  }, []);

  return (
    <>
      {/* Header: logo + wordmark + collapse/expand toggle. */}
      <div className={cn("mb-4 flex gap-2", rail ? "flex-col items-center" : "items-center px-1")}>
        <Link href="/" onClick={onNavigate} className="flex items-center gap-2.5">
          <motion.span
            whileHover={{ rotate: 12, scale: 1.08 }}
            transition={springSnappy}
            className="grid size-9 shrink-0 place-items-center drop-shadow-[0_2px_8px_rgba(124,58,237,0.45)]"
          >
            <Logo size={32} />
          </motion.span>
          {!rail && (
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight text-content">
                Violet Monitoring
              </span>
              <span className="block truncate text-[11px] text-faint">resources console</span>
            </span>
          )}
        </Link>
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={rail ? "Expand sidebar" : "Collapse sidebar"}
            title={rail ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-content",
              !rail && "ml-auto",
            )}
          >
            {rail ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        )}
      </div>

      <nav className="flex w-full flex-1 flex-col gap-1">
        <NavItem
          href="/"
          label="Overview"
          icon={LayoutDashboard}
          active={pathname === "/"}
          rail={rail}
          onNavigate={onNavigate}
          layoutId={layoutId}
        />

        {/* Resources category */}
        {rail ? (
          // Collapsed rail: a Layers toggle gates the resource icons, so closing
          // the category hides them here too (mirrors the full layout). The thin
          // divider clusters the group.
          <div className="my-1 flex flex-col gap-1 border-y border-border/50 py-1">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              title={open ? "Hide resources" : "Resources"}
              aria-label="Resources"
              aria-expanded={open}
              className={cn(
                "group relative flex items-center justify-center rounded-lg px-3 py-2 text-sm transition-colors",
                onResource ? "text-content" : "text-muted hover:bg-surface-2/60 hover:text-content",
              )}
            >
              <Layers size={18} className={cn("shrink-0", onResource && "text-accent")} />
            </button>
            {open &&
              RESOURCES.map((r) => (
                <NavItem
                  key={r.href}
                  href={r.href}
                  label={r.label}
                  icon={r.icon}
                  active={pathname === r.href}
                  rail
                  onNavigate={onNavigate}
                  layoutId={layoutId}
                />
              ))}
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className={cn(
                "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                onResource ? "text-content" : "text-muted hover:bg-surface-2/60 hover:text-content",
              )}
            >
              <Layers size={18} className={cn("shrink-0", onResource && "text-accent")} />
              <span className="flex-1 text-left">Resources</span>
              <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
            </button>
            <div className={cn("flex flex-col gap-1", !open && "hidden")}>
              {RESOURCES.map((r) => (
                <NavItem
                  key={r.href}
                  href={r.href}
                  label={r.label}
                  icon={r.icon}
                  active={pathname === r.href}
                  indent
                  onNavigate={onNavigate}
                  layoutId={layoutId}
                />
              ))}
            </div>
          </>
        )}

        <NavItem
          href="/projects"
          label="Projects"
          icon={Boxes}
          active={pathname.startsWith("/projects")}
          rail={rail}
          onNavigate={onNavigate}
          layoutId={layoutId}
        />
        <NavItem
          href="/files"
          label="Files"
          icon={FolderOpen}
          active={pathname.startsWith("/files")}
          rail={rail}
          onNavigate={onNavigate}
          layoutId={layoutId}
        />
        <NavItem
          href="/alerts"
          label="Alerts"
          icon={BellRing}
          active={pathname.startsWith("/alerts")}
          badge={alertCount}
          badgeCrit={critCount > 0}
          rail={rail}
          onNavigate={onNavigate}
          layoutId={layoutId}
        />
        <NavItem
          href="/settings"
          label="Settings"
          icon={Settings}
          active={pathname.startsWith("/settings")}
          rail={rail}
          onNavigate={onNavigate}
          layoutId={layoutId}
        />
      </nav>

      {!rail && (
        <div className="flex w-full items-center gap-2 rounded-lg border border-border px-3 py-2">
          <Activity
            size={15}
            className={alertCount === 0 ? "text-ok" : critCount > 0 ? "text-crit" : "text-warn"}
          />
          <span className="text-[11px] text-muted">
            {alertCount === 0
              ? "All systems nominal"
              : `${alertCount} active alert${alertCount > 1 ? "s" : ""}`}
          </span>
        </div>
      )}

      {/* Logout — only when the panel is protected by an access code. */}
      {auth?.authEnabled && (
        <button
          type="button"
          onClick={logout}
          title="Log out"
          aria-label="Log out"
          className={cn(
            "mt-1 flex items-center gap-2 rounded-lg text-sm text-muted transition-colors hover:bg-surface-2/60 hover:text-content",
            rail ? "w-auto justify-center px-3 py-2" : "w-full px-3 py-2",
          )}
        >
          <LogOut size={rail ? 18 : 16} className="shrink-0" />
          {!rail && <span>Log out</span>}
        </button>
      )}
    </>
  );
}

export function Sidebar({
  mobileOpen,
  onMobileClose,
}: {
  mobileOpen: boolean;
  onMobileClose: () => void;
}) {
  const pathname = usePathname();
  const close = useCallback(() => onMobileClose(), [onMobileClose]);
  const [collapsed, setCollapsed] = useState(false);

  // Restore the persisted collapse preference.
  useEffect(() => {
    let shouldCollapse = false;
    try {
      shouldCollapse = localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      /* ignore */
    }
    if (!shouldCollapse) return;
    const frame = requestAnimationFrame(() => setCollapsed(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const toggle = useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  // Close the drawer whenever the route changes (a nav item was tapped).
  useEffect(() => {
    close();
  }, [pathname, close]);

  // While the drawer is open: close on Escape and lock background scroll.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen, close]);

  return (
    <>
      {/* Desktop (≥ lg): full sidebar by default, collapsible to an icon rail via
          the toggle. Hidden below lg, where the drawer takes over. */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen flex-col gap-1 border-r border-border bg-bg-soft/40 py-4 backdrop-blur-sm transition-[width] duration-200 ease-out lg:flex",
          collapsed ? "w-16 items-center px-0" : "w-56 items-stretch px-3",
        )}
      >
        <SidebarBody rail={collapsed} onToggle={toggle} layoutPrefix="desk" />
      </aside>

      {/* Mobile / tablet (< lg): slide-in drawer with the full labeled nav. */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial="hidden" animate="show" exit="hidden">
            <motion.div
              className="absolute inset-0 bg-black/50 backdrop-blur-sm"
              variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
              transition={{ duration: 0.2 }}
              onClick={close}
              aria-hidden
            />
            <motion.aside
              className="absolute inset-y-0 left-0 flex w-64 max-w-[82%] flex-col gap-1 overflow-y-auto border-r border-border bg-bg-soft px-3 py-4 shadow-2xl"
              variants={{ hidden: { x: "-100%" }, show: { x: 0 } }}
              transition={springSnappy}
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
            >
              <button
                type="button"
                onClick={close}
                aria-label="Close menu"
                className="absolute right-3 top-4 grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-content"
              >
                <X size={18} />
              </button>
              <SidebarBody onNavigate={close} layoutPrefix="drawer" />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
