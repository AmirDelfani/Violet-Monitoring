"use client";

import { useEffect, useState } from "react";
import { BellRing, Check, ChevronDown, Loader2, Save, Send, Trash2, X } from "lucide-react";
import { useNotifyChannels, useNotifyConfig } from "@/lib/hooks";
import type { ChannelConfigView, NotifyConfigUpdate, NotifyLevel } from "@/lib/notify/types";
import { cn } from "@/lib/cn";

interface FieldMeta {
  key: string;
  label: string;
  secret?: boolean;
  placeholder?: string;
  type?: "select";
  options?: string[];
}

// Per-channel field layout. Secret fields are masked + write-only.
const FIELDS: Record<string, FieldMeta[]> = {
  ntfy: [
    { key: "topic", label: "Topic", placeholder: "violet-alerts" },
    { key: "url", label: "Server URL", placeholder: "https://ntfy.sh" },
    { key: "token", label: "Access token", secret: true, placeholder: "tk_… (optional)" },
  ],
  telegram: [
    { key: "botToken", label: "Bot token", secret: true, placeholder: "123456:ABC-DEF…" },
    { key: "chatId", label: "Chat ID", placeholder: "-1001234567890" },
  ],
  webhook: [
    { key: "url", label: "Webhook URL", secret: true, placeholder: "https://hooks.slack.com/…" },
    { key: "format", label: "Format", type: "select", options: ["auto", "slack", "discord", "raw"] },
  ],
};

interface TestResult {
  ok: boolean;
  ms: number;
  error?: string;
}

export function NotificationsSettings() {
  const { channels, refresh: refreshStatus } = useNotifyChannels();
  const { config, refresh: refreshConfig } = useNotifyConfig();

  const [open, setOpen] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState<string | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, TestResult>>({});

  // Seed editable drafts from server config (re-seeds after each save, which
  // clears secret inputs back to blank and reflects any cleared overrides).
  useEffect(() => {
    if (!config) return;
    const next: Record<string, Record<string, string>> = {};
    for (const c of config.channels) next[c.id] = { ...c.values };
    setDrafts(next);
  }, [config]);

  async function put(body: NotifyConfigUpdate, key: string) {
    setSaving(key);
    setSavedOk(null);
    try {
      const res = await fetch("/api/alerts/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`save failed (${res.status})`);
      await Promise.all([refreshConfig?.(), refreshStatus?.()]);
      setSavedOk(key);
      setTimeout(() => setSavedOk((k) => (k === key ? null : k)), 2000);
    } catch {
      /* leave the form as-is; status row reflects reality on next poll */
    } finally {
      setSaving(null);
    }
  }

  function saveChannel(id: string) {
    const meta = FIELDS[id] ?? [];
    const draft = drafts[id] ?? {};
    const patch: Record<string, string> = {};
    for (const f of meta) {
      const v = (draft[f.key] ?? "").trim();
      if (f.secret) {
        if (v !== "") patch[f.key] = v; // blank secret → keep existing
      } else {
        patch[f.key] = v; // blank non-secret → clear override (fall back to env)
      }
    }
    void put({ [id]: patch } as NotifyConfigUpdate, id);
  }

  function clearChannel(id: string) {
    const meta = FIELDS[id] ?? [];
    const patch = Object.fromEntries(meta.map((f) => [f.key, ""]));
    void put({ [id]: patch } as NotifyConfigUpdate, id);
  }

  async function test(channel: string) {
    setTesting(channel);
    try {
      const res = await fetch("/api/alerts/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel }),
      });
      const data = await res.json();
      const r = data.results?.[0];
      if (r) setResults((prev) => ({ ...prev, [channel]: { ok: r.ok, ms: r.ms, error: r.error } }));
      refreshStatus?.();
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [channel]: { ok: false, ms: 0, error: err instanceof Error ? err.message : "failed" },
      }));
    } finally {
      setTesting(null);
    }
  }

  const cfgById = new Map<string, ChannelConfigView>((config?.channels ?? []).map((c) => [c.id, c]));
  const minLevel = config?.minLevel ?? "warn";

  return (
    <div className="space-y-4">
      <p className="text-xs text-faint">
        Notifications reach you when you&apos;re away from the dashboard. Add a channel below — values
        you save here are stored on the server and take precedence over environment variables.
      </p>

      {/* Minimum level */}
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2">
        <div className="min-w-0">
          <div className="text-sm text-content">Notify at level</div>
          <div className="text-[11px] text-faint">
            {minLevel === "warn" ? "Warnings and criticals" : "Criticals only"}
            {config?.minLevelFromEnv ? " · from environment" : ""}
          </div>
        </div>
        <div className="inline-flex shrink-0 gap-1 rounded-lg border border-border bg-bg-soft/60 p-1">
          {(["warn", "crit"] as NotifyLevel[]).map((lvl) => (
            <button
              key={lvl}
              onClick={() => put({ minLevel: lvl }, "minLevel")}
              disabled={saving === "minLevel"}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors",
                minLevel === lvl ? "bg-accent text-bg" : "text-muted hover:text-content",
              )}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Channels */}
      <div className="space-y-2">
        {(channels ?? []).map((c) => {
          const r = results[c.id];
          const cfg = cfgById.get(c.id);
          const expanded = open === c.id;
          const fields = FIELDS[c.id] ?? [];
          return (
            <div key={c.id} className="rounded-lg border border-border/60">
              <div className="flex items-center justify-between gap-3 px-3 py-2">
                <button
                  onClick={() => setOpen((o) => (o === c.id ? null : c.id))}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  aria-expanded={expanded}
                >
                  <span className={cn("size-2 shrink-0 rounded-full", c.configured ? "bg-ok" : "bg-faint/50")} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm text-content">
                      {c.label}
                      {c.configured ? (
                        <span className="text-[10px] uppercase tracking-wide text-ok">configured</span>
                      ) : (
                        <span className="text-[10px] uppercase tracking-wide text-faint">not set</span>
                      )}
                    </div>
                    <div className="truncate text-[11px] text-faint">
                      {r
                        ? r.ok
                          ? `last test ok (${r.ms}ms)`
                          : `last test failed: ${r.error}`
                        : c.configured
                          ? "Tap to edit"
                          : "Tap to add"}
                    </div>
                  </div>
                  <ChevronDown
                    size={15}
                    className={cn("ml-auto shrink-0 text-faint transition-transform", expanded && "rotate-180")}
                  />
                </button>

                <button
                  onClick={() => test(c.id)}
                  disabled={!c.configured || testing === c.id}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                    c.configured
                      ? "border-border text-muted hover:border-accent/40 hover:bg-accent/10 hover:text-content"
                      : "cursor-not-allowed border-border/40 text-faint/50",
                  )}
                >
                  {testing === c.id ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : r ? (
                    r.ok ? (
                      <Check size={12} className="text-ok" />
                    ) : (
                      <X size={12} className="text-crit" />
                    )
                  ) : (
                    <Send size={12} />
                  )}
                  Test
                </button>
              </div>

              {expanded && (
                <div className="space-y-3 border-t border-border/60 px-3 py-3">
                  {fields.map((f) => {
                    const present = cfg?.present?.[f.key];
                    const fromEnv = cfg?.fromEnv?.[f.key];
                    const placeholder = f.secret
                      ? present
                        ? fromEnv
                          ? "•••••• (from environment)"
                          : "•••••• (saved — blank keeps it)"
                        : f.placeholder
                      : fromEnv && present
                        ? "(from environment)"
                        : f.placeholder;
                    return (
                      <label key={f.key} className="block">
                        <span className="mb-1 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-faint">
                          {f.label}
                          {fromEnv && present && (
                            <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[9px] normal-case text-muted">
                              env
                            </span>
                          )}
                        </span>
                        {f.type === "select" ? (
                          <select
                            value={drafts[c.id]?.[f.key] ?? ""}
                            onChange={(e) =>
                              setDrafts((d) => ({ ...d, [c.id]: { ...d[c.id], [f.key]: e.target.value } }))
                            }
                            className="w-full rounded-md border border-border bg-bg-soft/60 px-2.5 py-1.5 text-sm text-content outline-none focus:border-accent/50"
                          >
                            <option value="">{placeholder ?? "auto"}</option>
                            {f.options?.map((o) => (
                              <option key={o} value={o}>
                                {o}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={f.secret ? "password" : "text"}
                            autoComplete="off"
                            spellCheck={false}
                            value={drafts[c.id]?.[f.key] ?? ""}
                            placeholder={placeholder}
                            onChange={(e) =>
                              setDrafts((d) => ({ ...d, [c.id]: { ...d[c.id], [f.key]: e.target.value } }))
                            }
                            className="w-full rounded-md border border-border bg-bg-soft/60 px-2.5 py-1.5 font-mono text-sm text-content outline-none placeholder:text-faint/60 focus:border-accent/50"
                          />
                        )}
                      </label>
                    );
                  })}

                  {c.id === "telegram" && (
                    <label className="flex items-center justify-between gap-3 rounded-md border border-border/60 px-2.5 py-2">
                      <span className="min-w-0">
                        <span className="text-sm text-content">Interactive file bot</span>
                        <span className="block text-[11px] text-faint">
                          Lets the bot answer <span className="font-mono">/ls</span>,{" "}
                          <span className="font-mono">/get</span> and accept uploads, scoped to
                          your files area. Needs the bot token + chat ID above; only your chat ID
                          is allowed. Send <span className="font-mono">/start</span> to your bot to
                          test.
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={!!cfg?.commands}
                        onChange={(e) => put({ telegram: { commands: e.target.checked } }, "telegram")}
                        className="size-4 shrink-0 accent-[var(--accent)]"
                      />
                    </label>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() => saveChannel(c.id)}
                      disabled={saving === c.id}
                      className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                      {saving === c.id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : savedOk === c.id ? (
                        <Check size={12} />
                      ) : (
                        <Save size={12} />
                      )}
                      {savedOk === c.id ? "Saved" : "Save"}
                    </button>
                    <button
                      onClick={() => clearChannel(c.id)}
                      disabled={saving === c.id}
                      className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-faint transition-colors hover:border-crit/40 hover:text-crit disabled:opacity-60"
                      title="Clear saved values for this channel (reverts to environment variables, if any)"
                    >
                      <Trash2 size={12} />
                      Clear
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {channels && channels.every((c) => !c.configured) && (
          <p className="flex items-center gap-1.5 pt-1 text-xs text-faint">
            <BellRing size={12} /> No channels configured yet — expand one above to add it.
          </p>
        )}
      </div>
    </div>
  );
}
