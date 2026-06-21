/**
 * Persisted notification config — the source of truth for channel settings the
 * user enters in the Settings panel. UI overrides win over environment vars;
 * env remains a fallback (so existing env-only deployments keep working).
 *
 * Persistence reuses the VIOLET_STATE_DIR convention (atomic tmp-write+rename).
 * When no state dir is set we fall back to ./.violet-state so edits still
 * survive a restart for a single-container deployment. Any I/O failure degrades
 * to in-memory only (the running process still honors the change).
 *
 * The cache lives on globalThis so the API routes, the watcher, and the
 * Telegram bot — all in one Node process — share one view. Reads are sync so
 * the channels' `isConfigured()` (sync contract) can use them directly.
 *
 * Server-only. Never expose secret values to the client.
 */

import "server-only";
import { join } from "node:path";
import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { STATE_DIR } from "../watch/config";
import type {
  ChannelConfigView,
  NotifyConfigUpdate,
  NotifyConfigView,
  NotifyLevel,
} from "./types";

export interface StoredNotifyConfig {
  minLevel?: NotifyLevel;
  ntfy?: { url?: string; topic?: string; token?: string };
  telegram?: { botToken?: string; chatId?: string; commands?: boolean };
  webhook?: { url?: string; format?: string };
}

const FILE = "notify-config.json";
const CONFIG_DIR = STATE_DIR || join(process.cwd(), ".violet-state");

const KEY = Symbol.for("violet.notify.config");
interface Cache {
  config: StoredNotifyConfig;
  loaded: boolean;
}
type Holder = { [KEY]?: Cache };

function cache(): Cache {
  const g = globalThis as Holder;
  if (!g[KEY]) g[KEY] = { config: {}, loaded: false };
  return g[KEY]!;
}

function ensureLoaded(): StoredNotifyConfig {
  const c = cache();
  if (c.loaded) return c.config;
  try {
    const raw = readFileSync(join(CONFIG_DIR, FILE), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") c.config = parsed as StoredNotifyConfig;
  } catch {
    /* missing/corrupt → empty overrides */
  }
  c.loaded = true;
  return c.config;
}

export function saveStoredConfig(next: StoredNotifyConfig): void {
  const c = cache();
  c.config = next;
  c.loaded = true;
  try {
    mkdirSync(CONFIG_DIR, { recursive: true });
    const tmp = join(CONFIG_DIR, `.${FILE}.${process.pid}.tmp`);
    const dest = join(CONFIG_DIR, FILE);
    writeFileSync(tmp, JSON.stringify(next, null, 2), "utf8");
    renameSync(tmp, dest);
  } catch {
    /* degrade to in-memory only */
  }
}

function envTrim(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

// --- resolution: stored override → env fallback ----------------------------

export function resolveNtfy(): { url: string; topic: string; token: string } {
  const s = ensureLoaded().ntfy ?? {};
  return {
    url: s.url || envTrim("NTFY_URL") || "https://ntfy.sh",
    topic: s.topic || envTrim("NTFY_TOPIC") || "",
    token: s.token || envTrim("NTFY_TOKEN") || "",
  };
}

export function resolveTelegram(): {
  botToken: string;
  chatId: string;
  commands: boolean;
} {
  const s = ensureLoaded().telegram ?? {};
  const cmdEnv = (process.env.VIOLET_TELEGRAM_BOT || "").trim().toLowerCase();
  return {
    botToken: s.botToken || envTrim("TELEGRAM_BOT_TOKEN") || "",
    chatId: s.chatId || envTrim("TELEGRAM_CHAT_ID") || "",
    commands: typeof s.commands === "boolean" ? s.commands : cmdEnv === "on" || cmdEnv === "true",
  };
}

export function resolveWebhook(): { url: string; format: string } {
  const s = ensureLoaded().webhook ?? {};
  return {
    url: s.url || envTrim("ALERT_WEBHOOK_URL") || "",
    format: s.format || envTrim("ALERT_WEBHOOK_FORMAT") || "auto",
  };
}

export function getMinLevel(): NotifyLevel {
  const s = ensureLoaded();
  if (s.minLevel === "crit" || s.minLevel === "warn") return s.minLevel;
  return envTrim("VIOLET_NOTIFY_MIN_LEVEL")?.toLowerCase() === "crit" ? "crit" : "warn";
}

// --- settings-UI view + update ---------------------------------------------

export function buildConfigView(): NotifyConfigView {
  const stored = ensureLoaded();
  const ntfy = stored.ntfy ?? {};
  const tg = stored.telegram ?? {};
  const wh = stored.webhook ?? {};
  const r = { ntfy: resolveNtfy(), tg: resolveTelegram(), wh: resolveWebhook() };

  const channels: ChannelConfigView[] = [
    {
      id: "ntfy",
      label: "ntfy",
      values: { url: ntfy.url ?? "", topic: ntfy.topic ?? "", token: "" },
      present: { url: !!r.ntfy.url, topic: !!r.ntfy.topic, token: !!r.ntfy.token },
      fromEnv: {
        url: !ntfy.url && !!envTrim("NTFY_URL"),
        topic: !ntfy.topic && !!envTrim("NTFY_TOPIC"),
        token: !ntfy.token && !!envTrim("NTFY_TOKEN"),
      },
    },
    {
      id: "telegram",
      label: "Telegram",
      values: { botToken: "", chatId: tg.chatId ?? "" },
      present: { botToken: !!r.tg.botToken, chatId: !!r.tg.chatId },
      fromEnv: {
        botToken: !tg.botToken && !!envTrim("TELEGRAM_BOT_TOKEN"),
        chatId: !tg.chatId && !!envTrim("TELEGRAM_CHAT_ID"),
      },
      commands: r.tg.commands,
    },
    {
      id: "webhook",
      label: "Webhook",
      values: { url: "", format: wh.format ?? "" },
      present: { url: !!r.wh.url, format: !!r.wh.format },
      fromEnv: {
        url: !wh.url && !!envTrim("ALERT_WEBHOOK_URL"),
        format: !wh.format && !!envTrim("ALERT_WEBHOOK_FORMAT"),
      },
    },
  ];

  return {
    minLevel: getMinLevel(),
    minLevelFromEnv: !(stored.minLevel === "warn" || stored.minLevel === "crit"),
    channels,
  };
}

type ChannelKey = "ntfy" | "telegram" | "webhook";

function applyChannel(
  cur: StoredNotifyConfig,
  key: ChannelKey,
  patch: Record<string, string | boolean | undefined> | undefined,
  fields: string[],
): void {
  if (!patch) return;
  const obj: Record<string, string | boolean> = { ...((cur[key] as Record<string, string | boolean>) ?? {}) };
  for (const f of fields) {
    const v = patch[f];
    if (typeof v !== "string") continue; // omitted → keep
    const t = v.trim();
    if (t === "") delete obj[f]; // "" → clear override (fall back to env)
    else obj[f] = t;
  }
  cur[key] = obj as never;
}

export function applyConfigUpdate(update: NotifyConfigUpdate): NotifyConfigView {
  const cur: StoredNotifyConfig = JSON.parse(JSON.stringify(ensureLoaded()));

  if (update.minLevel === "warn" || update.minLevel === "crit") cur.minLevel = update.minLevel;

  applyChannel(cur, "ntfy", update.ntfy, ["url", "topic", "token"]);
  applyChannel(cur, "telegram", update.telegram, ["botToken", "chatId"]);
  if (update.telegram && typeof update.telegram.commands === "boolean") {
    cur.telegram = { ...(cur.telegram ?? {}), commands: update.telegram.commands };
  }
  applyChannel(cur, "webhook", update.webhook, ["url", "format"]);

  // Drop empty channel objects so the stored file stays tidy.
  for (const k of ["ntfy", "telegram", "webhook"] as ChannelKey[]) {
    const obj = cur[k] as Record<string, unknown> | undefined;
    if (obj && Object.keys(obj).length === 0) delete cur[k];
  }

  saveStoredConfig(cur);
  return buildConfigView();
}
