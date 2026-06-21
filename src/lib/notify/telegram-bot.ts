/**
 * Telegram file bot — interactive `/ls`, `/get`, and uploads over Telegram,
 * scoped to the shared files area (FILES_ROOT, same as the /files web tab).
 *
 * Lifecycle mirrors the metrics watcher (src/lib/watch/runtime.ts):
 *  - One instance via a globalThis Symbol (survives HMR / double register()).
 *  - Self-scheduling `unref` setTimeout loop (long-poll getUpdates); an idle
 *    process can still exit.
 *  - Config is re-read every iteration from resolveTelegram(), so toggling the
 *    bot on/off (or changing the token) in Settings takes effect without a
 *    restart. When commands are off or the token/chat id are missing it just
 *    idles (no network).
 *
 * SECURITY:
 *  - Only messages from the configured chat id are honored; everything else is
 *    ignored silently (no engagement with strangers).
 *  - All file access goes through the FILES_ROOT guards in lib/files/store,
 *    so the bot can never read or write outside that directory.
 *  - Assumes a SINGLE server instance (like the watcher): two pollers sharing
 *    one bot token would get 409 Conflict from Telegram's getUpdates.
 *
 * Server-only; started from src/instrumentation.ts after a runtime guard.
 */

import "server-only";
import { openAsBlob } from "node:fs";
import { writeFile } from "node:fs/promises";
import { resolveTelegram } from "./config-store";
import {
  listDir,
  resolveFile,
  resolveUploadDir,
  safeUploadTarget,
  relOf,
  MAX_UPLOAD_BYTES,
} from "../files/store";

const KEY = Symbol.for("violet.telegram.bot");
type Holder = { [KEY]?: TelegramBot };

const LONG_POLL_SEC = 30; // getUpdates long-poll window
const IDLE_MS = 5000; // recheck cadence when the bot is disabled/unconfigured
const ERROR_BACKOFF_MS = 5000; // wait after a network / API error (incl. 409)
// Telegram Bot API caps: getFile downloads at 20 MB, sendDocument at 50 MB.
const TG_DOWNLOAD_MAX = 20 * 1024 * 1024;
const TG_SEND_MAX = 50 * 1024 * 1024;

/** API base. Override with VIOLET_TELEGRAM_API_BASE to use a self-hosted Bot
 *  API server (which lifts the file-size caps). Default is the public API. */
function apiBase(): string {
  return (process.env.VIOLET_TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/+$/, "");
}

// --- minimal Telegram types -------------------------------------------------

interface TgDocument {
  file_id: string;
  file_name?: string;
  file_size?: number;
}
interface TgMessage {
  message_id: number;
  chat: { id: number | string };
  text?: string;
  caption?: string;
  document?: TgDocument;
}
interface TgUpdate {
  update_id: number;
  message?: TgMessage;
}

// --- Telegram API helpers ---------------------------------------------------

async function tgApi<T>(token: string, method: string, body: unknown, timeoutMs: number): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${apiBase()}/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
    if (!data.ok) throw new Error(data.description || `telegram ${method} HTTP ${res.status}`);
    return data.result as T;
  } finally {
    clearTimeout(timer);
  }
}

async function sendMessage(token: string, chatId: string, text: string): Promise<void> {
  // Plain text (no parse_mode) so arbitrary file names can't break formatting.
  await tgApi(token, "sendMessage", { chat_id: chatId, text, disable_web_page_preview: true }, 10000).catch(
    () => {},
  );
}

async function sendDocument(token: string, chatId: string, abs: string, name: string): Promise<void> {
  const form = new FormData();
  form.append("chat_id", chatId);
  form.append("document", await openAsBlob(abs), name);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const res = await fetch(`${apiBase()}/bot${token}/sendDocument`, {
      method: "POST",
      body: form,
      signal: ctrl.signal,
    });
    const data = (await res.json()) as { ok: boolean; description?: string };
    if (!data.ok) throw new Error(data.description || `sendDocument HTTP ${res.status}`);
  } finally {
    clearTimeout(timer);
  }
}

async function downloadFile(token: string, fileId: string, maxBytes: number): Promise<Buffer> {
  const f = await tgApi<{ file_path?: string; file_size?: number }>(
    token,
    "getFile",
    { file_id: fileId },
    10000,
  );
  if (f.file_size && f.file_size > maxBytes) throw new Error("file too large");
  if (!f.file_path) throw new Error("no file path");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const res = await fetch(`${apiBase()}/file/bot${token}/${f.file_path}`, {
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`download HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

// --- formatting -------------------------------------------------------------

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

const HELP = [
  "🤖 Violet Monitoring — file bot",
  "",
  "/ls [path] — list a folder (default: the root)",
  "/get <path> — download a file",
  "Send a file (optionally with a folder name as the caption) — upload it",
  "",
  "All paths are relative to the shared files area.",
].join("\n");

// --- the bot ----------------------------------------------------------------

class TelegramBot {
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private token = "";
  private offset = 0;
  private loggedAt = 0;

  start(): void {
    this.scheduleNext(0);
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private scheduleNext(delay: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.loop(), delay);
    (this.timer as { unref?: () => void }).unref?.();
  }

  private async loop(): Promise<void> {
    if (this.stopped) return;
    let nextDelay = IDLE_MS;
    try {
      const cfg = resolveTelegram();
      if (cfg.commands && cfg.botToken && cfg.chatId) {
        if (cfg.botToken !== this.token) {
          // New/changed token → reset the cursor and drop any backlog so the
          // bot only answers messages sent while it's actually online.
          this.token = cfg.botToken;
          this.offset = 0;
          await tgApi(this.token, "deleteWebhook", { drop_pending_updates: true }, 10000).catch(() => {});
        }
        const updates = await tgApi<TgUpdate[]>(
          this.token,
          "getUpdates",
          { offset: this.offset, timeout: LONG_POLL_SEC, allowed_updates: ["message"] },
          (LONG_POLL_SEC + 15) * 1000,
        );
        for (const u of updates) {
          this.offset = u.update_id + 1;
          if (u.message) await this.handle(cfg.botToken, String(cfg.chatId), u.message).catch((e) => this.logOnce(e));
        }
        nextDelay = 0; // long poll already waited; go straight to the next one
      }
    } catch (err) {
      this.logOnce(err);
      nextDelay = ERROR_BACKOFF_MS;
    } finally {
      this.scheduleNext(nextDelay);
    }
  }

  /** Handle one message. Ignores anything not from the authorized chat. */
  private async handle(token: string, authedChatId: string, msg: TgMessage): Promise<void> {
    if (String(msg.chat.id) !== authedChatId) return; // not the owner — ignore silently

    if (msg.document) return this.handleUpload(token, authedChatId, msg, msg.document);

    const text = (msg.text || "").trim();
    if (!text.startsWith("/")) {
      await sendMessage(token, authedChatId, "Send /help to see what I can do.");
      return;
    }

    // "/get@MyBot foo" → cmd "/get", rest "foo"
    const sp = text.indexOf(" ");
    const cmd = (sp === -1 ? text : text.slice(0, sp)).split("@")[0].toLowerCase();
    const arg = sp === -1 ? "" : text.slice(sp + 1).trim();

    switch (cmd) {
      case "/start":
      case "/help":
        await sendMessage(token, authedChatId, HELP);
        return;
      case "/ls":
        await this.handleLs(token, authedChatId, arg);
        return;
      case "/get":
        await this.handleGet(token, authedChatId, arg);
        return;
      default:
        await sendMessage(token, authedChatId, "Unknown command. Send /help.");
    }
  }

  private async handleLs(token: string, chatId: string, path: string): Promise<void> {
    try {
      const listing = listDir(path);
      const here = listing.path ? `/${listing.path}` : "/";
      if (listing.entries.length === 0) {
        await sendMessage(token, chatId, `📂 ${here}\n(empty)`);
        return;
      }
      const lines = listing.entries.map((e) =>
        e.type === "dir" ? `📁 ${e.name}/` : `📄 ${e.name}  (${humanSize(e.size)})`,
      );
      await sendMessage(token, chatId, [`📂 ${here}`, ...lines].join("\n"));
    } catch (err) {
      await sendMessage(token, chatId, `❌ ${friendly(err)}`);
    }
  }

  private async handleGet(token: string, chatId: string, path: string): Promise<void> {
    if (!path) {
      await sendMessage(token, chatId, "Usage: /get <path>");
      return;
    }
    const file = resolveFile(path);
    if (!file) {
      await sendMessage(token, chatId, "❌ Not found (or not a regular file).");
      return;
    }
    try {
      const blob = await openAsBlob(file.abs);
      if (blob.size > TG_SEND_MAX) {
        await sendMessage(token, chatId, `❌ Too large to send (${humanSize(blob.size)} > 50 MB).`);
        return;
      }
    } catch {
      /* size check is best-effort; fall through to the send attempt */
    }
    try {
      await sendDocument(token, chatId, file.abs, file.name);
    } catch (err) {
      await sendMessage(token, chatId, `❌ Couldn't send that file: ${friendly(err)}`);
    }
  }

  private async handleUpload(
    token: string,
    chatId: string,
    msg: TgMessage,
    doc: TgDocument,
  ): Promise<void> {
    const maxBytes = Math.min(MAX_UPLOAD_BYTES, TG_DOWNLOAD_MAX);
    if (doc.file_size && doc.file_size > maxBytes) {
      await sendMessage(
        token,
        chatId,
        `❌ Too large (${humanSize(doc.file_size)}). Bot uploads are capped at ${humanSize(maxBytes)}.`,
      );
      return;
    }
    // An optional caption names the destination folder (relative to root).
    const dirRel = (msg.caption || "").trim();
    const dirAbs = resolveUploadDir(dirRel);
    if (!dirAbs) {
      await sendMessage(token, chatId, "❌ Bad destination folder.");
      return;
    }
    const target = safeUploadTarget(dirAbs, doc.file_name || "");
    if (!target) {
      await sendMessage(token, chatId, "❌ Bad or missing file name.");
      return;
    }
    try {
      const data = await downloadFile(token, doc.file_id, maxBytes);
      await writeFile(target, data);
      await sendMessage(token, chatId, `✅ Saved as /${relOf(target)} (${humanSize(data.length)}).`);
    } catch (err) {
      await sendMessage(token, chatId, `❌ Upload failed: ${friendly(err)}`);
    }
  }

  private logOnce(err: unknown): void {
    const now = Date.now();
    if (now - this.loggedAt < 60_000) return;
    this.loggedAt = now;
    console.warn("[violet-telegram-bot]", err instanceof Error ? err.message : err);
  }
}

function friendly(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  if (m === "path_outside_root") return "Path is outside the shared area.";
  if (m === "not_a_directory") return "That's not a folder.";
  if (m.includes("ENOENT")) return "Not found.";
  return m;
}

// --- singleton accessors ----------------------------------------------------

export function startTelegramBot(): void {
  const g = globalThis as Holder;
  if (g[KEY]) return; // already running
  const bot = new TelegramBot();
  g[KEY] = bot;
  bot.start();
}
