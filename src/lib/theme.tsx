"use client";

/**
 * Global theme system. Applies a `data-theme` (mode) and `data-accent` attribute
 * to <html> so the entire site re-themes, and persists the choice to
 * localStorage. The matching CSS variable overrides live in globals.css.
 *
 * A small inline script in the root layout (NO_FLASH_SCRIPT) sets these
 * attributes before paint to avoid a flash of the wrong theme. The provider
 * only persists/applies AFTER hydration so it never clobbers the saved value.
 */

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type ThemeMode = "dark" | "light";
export type Accent = "violet" | "cyan" | "emerald" | "amber" | "rose";

export const ACCENTS: { id: Accent; label: string; swatch: string }[] = [
  { id: "violet", label: "Violet", swatch: "#a78bfa" },
  { id: "cyan", label: "Cyan", swatch: "#22d3ee" },
  { id: "emerald", label: "Emerald", swatch: "#34d399" },
  { id: "amber", label: "Amber", swatch: "#fbbf24" },
  { id: "rose", label: "Rose", swatch: "#fb7185" },
];

export const STORAGE_KEY = "violet-monitoring-theme";
export const DEFAULT_MODE: ThemeMode = "dark";
export const DEFAULT_ACCENT: Accent = "violet";

interface ThemeState {
  mode: ThemeMode;
  accent: Accent;
  setMode: (m: ThemeMode) => void;
  toggleMode: () => void;
  setAccent: (a: Accent) => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(DEFAULT_MODE);
  const [accent, setAccent] = useState<Accent>(DEFAULT_ACCENT);
  const [hydrated, setHydrated] = useState(false);

  // Read the saved preference once, on mount.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
        if (saved.mode === "dark" || saved.mode === "light") setMode(saved.mode);
        if (ACCENTS.some((a) => a.id === saved.accent)) setAccent(saved.accent);
      } catch {
        /* ignore */
      }
      setHydrated(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // Apply to <html> + persist whenever the user changes the theme.
  useEffect(() => {
    if (!hydrated) return;
    const el = document.documentElement;
    el.dataset.theme = mode;
    el.dataset.accent = accent;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode, accent }));
    } catch {
      /* ignore */
    }
  }, [mode, accent, hydrated]);

  const toggleMode = () => setMode((m) => (m === "dark" ? "light" : "dark"));

  return (
    <ThemeContext.Provider value={{ mode, accent, setMode, toggleMode, setAccent }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}

/** Inline script for the root layout — runs before paint to prevent FOUC. */
export const NO_FLASH_SCRIPT = `(function(){try{var t=JSON.parse(localStorage.getItem('${STORAGE_KEY}')||'{}');var m=(t.mode==='light'||t.mode==='dark')?t.mode:'${DEFAULT_MODE}';var a=['violet','cyan','emerald','amber','rose'].indexOf(t.accent)>-1?t.accent:'${DEFAULT_ACCENT}';document.documentElement.dataset.theme=m;document.documentElement.dataset.accent=a;}catch(e){document.documentElement.dataset.theme='${DEFAULT_MODE}';document.documentElement.dataset.accent='${DEFAULT_ACCENT}';}})();`;
