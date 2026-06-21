import type { NotifyChannel, NotifyMessage } from "../types";
import { resolveNtfy } from "../config-store";

/** ntfy.sh push channel. Topic presence enables it; token optional. Config comes
 *  from the settings UI (persisted) with env vars as a fallback. */
export const ntfyChannel: NotifyChannel = {
  id: "ntfy",
  label: "ntfy",
  isConfigured() {
    return !!resolveNtfy().topic;
  },
  async send(msg: NotifyMessage) {
    const cfg = resolveNtfy();
    const base = cfg.url.replace(/\/+$/, "");
    const topic = cfg.topic;

    const headers: Record<string, string> = {
      Title: msg.title,
      Priority: msg.level === "crit" ? "urgent" : "high",
      Tags: msg.kind === "resolved" ? "white_check_mark" : msg.level === "crit" ? "rotating_light" : "warning",
    };
    if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;

    const res = await fetch(`${base}/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers,
      body: msg.body,
    });
    if (!res.ok) throw new Error(`ntfy HTTP ${res.status}`);
  },
};
