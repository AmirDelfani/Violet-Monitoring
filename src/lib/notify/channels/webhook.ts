import type { NotifyChannel, NotifyMessage } from "../types";
import { resolveWebhook } from "../config-store";

/**
 * Generic webhook channel. Covers Slack, Discord, n8n, and email-relay
 * endpoints. Body shape is chosen by the configured format (auto detects Slack
 * and Discord by host). Config comes from the settings UI (persisted) with env
 * vars as a fallback.
 */
export const webhookChannel: NotifyChannel = {
  id: "webhook",
  label: "Webhook",
  isConfigured() {
    return !!resolveWebhook().url;
  },
  async send(msg: NotifyMessage) {
    const cfg = resolveWebhook();
    const url = cfg.url;
    const fmt = cfg.format.toLowerCase();
    const text = `${prefix(msg)} ${msg.title}\n${msg.body}`;

    let payload: unknown;
    const shape = fmt === "auto" ? detect(url) : fmt;
    if (shape === "slack") payload = { text };
    else if (shape === "discord") payload = { content: text };
    else payload = { level: msg.level, kind: msg.kind, title: msg.title, body: msg.body };

    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`webhook HTTP ${res.status}`);
  },
};

function detect(url: string): "slack" | "discord" | "raw" {
  try {
    const host = new URL(url).host;
    if (host.includes("slack.com")) return "slack";
    if (host.includes("discord.com") || host.includes("discordapp.com")) return "discord";
  } catch {
    /* ignore */
  }
  return "raw";
}

function prefix(msg: NotifyMessage): string {
  if (msg.kind === "resolved") return "✅ RESOLVED:";
  return msg.level === "crit" ? "🚨 CRITICAL:" : "⚠️ WARNING:";
}
