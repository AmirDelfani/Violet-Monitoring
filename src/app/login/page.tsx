"use client";

import { useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Logo";
import { springSnappy } from "@/lib/motion";

/** Only allow same-origin relative paths as the post-login destination. */
function safeNext(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get("next") ?? "/";
    if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  } catch {
    /* ignore */
  }
  return "/";
}

export default function LoginPage() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (res.ok) {
        // Full-document navigation so the new cookie rides the next request and
        // the dashboard shell mounts fresh.
        window.location.href = safeNext();
        return;
      }
      setError(res.status === 401 ? "Incorrect code. Try again." : `Login failed (${res.status}).`);
      setBusy(false);
    } catch {
      setError("Could not reach the server.");
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center p-6">
      <div className="bg-grid pointer-events-none fixed inset-0 -z-10" aria-hidden />
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={springSnappy}
        className="w-full max-w-sm rounded-2xl border border-border bg-bg-soft/60 p-7 shadow-2xl backdrop-blur-sm"
      >
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="mb-3 grid size-14 place-items-center drop-shadow-[0_2px_12px_rgba(124,58,237,0.5)]">
            <Logo size={52} />
          </span>
          <h1 className="text-lg font-semibold tracking-tight text-content">Violet Monitoring</h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-faint">
            <ShieldCheck size={13} /> Enter your access code to continue
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-faint">
              Access code
            </span>
            <div className="relative">
              <KeyRound
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
              />
              <input
                type="password"
                autoFocus
                autoComplete="current-password"
                spellCheck={false}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-border bg-bg/60 py-2.5 pl-9 pr-3 font-mono text-sm text-content outline-none placeholder:text-faint/60 focus:border-accent/60"
              />
            </div>
          </label>

          {error && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-xs text-crit"
            >
              {error}
            </motion.p>
          )}

          <button
            type="submit"
            disabled={busy || !code.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2.5 text-sm font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
            {busy ? "Unlocking…" : "Unlock panel"}
          </button>
        </form>
      </motion.div>
    </main>
  );
}
