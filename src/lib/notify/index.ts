/**
 * Notification dispatcher. Owns the channel registry, per-channel status, retry
 * with timeout, and a global token-bucket backstop. A dead channel never blocks
 * the others (Promise.allSettled) and never throws into the watcher loop.
 *
 * Server-only. Held in a globalThis singleton so the watcher and the API routes
 * share one dispatcher (and its status).
 */

import "server-only";
import { ntfyChannel } from "./channels/ntfy";
import { webhookChannel } from "./channels/webhook";
import { telegramChannel } from "./channels/telegram";
import type { ChannelStatus, NotifyChannel, NotifyMessage } from "./types";

const CHANNELS: NotifyChannel[] = [ntfyChannel, webhookChannel, telegramChannel];

interface Status {
  lastOk: number | null;
  lastError: number | null;
  lastErrorMessage: string | null;
}

interface DispatcherState {
  status: Map<string, Status>;
  /** Token bucket: max sends per window across all channels. */
  tokens: number;
  windowStart: number;
}

const KEY = Symbol.for("violet.notify.dispatcher");
type Holder = { [KEY]?: DispatcherState };

const SEND_TIMEOUT_MS = 5000;
const RETRY_DELAYS = [1000, 4000, 10000];
const BUCKET_MAX = 20;
const BUCKET_WINDOW_MS = 60_000;

function state(): DispatcherState {
  const g = globalThis as Holder;
  if (!g[KEY]) g[KEY] = { status: new Map(), tokens: BUCKET_MAX, windowStart: Date.now() };
  return g[KEY]!;
}

function statusFor(id: string): Status {
  const s = state();
  let st = s.status.get(id);
  if (!st) {
    st = { lastOk: null, lastError: null, lastErrorMessage: null };
    s.status.set(id, st);
  }
  return st;
}

/** Refill/consume the token bucket. Returns false when exhausted. */
function takeToken(now: number): boolean {
  const s = state();
  if (now - s.windowStart >= BUCKET_WINDOW_MS) {
    s.tokens = BUCKET_MAX;
    s.windowStart = now;
  }
  if (s.tokens <= 0) return false;
  s.tokens -= 1;
  return true;
}

function enabledChannels(): NotifyChannel[] {
  return CHANNELS.filter((c) => {
    try {
      return c.isConfigured();
    } catch {
      return false;
    }
  });
}

export function anyChannelConfigured(): boolean {
  return enabledChannels().length > 0;
}

async function withTimeout(p: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<void>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  try {
    await Promise.race([p, timeout]);
  } finally {
    clearTimeout(timer!);
  }
}

async function sendWithRetry(channel: NotifyChannel, msg: NotifyMessage): Promise<void> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    try {
      await withTimeout(channel.send(msg), SEND_TIMEOUT_MS);
      const st = statusFor(channel.id);
      st.lastOk = Date.now();
      st.lastErrorMessage = null;
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < RETRY_DELAYS.length) {
        await new Promise((r) => setTimeout(r, RETRY_DELAYS[attempt]));
      }
    }
  }
  const st = statusFor(channel.id);
  st.lastError = Date.now();
  st.lastErrorMessage = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw lastErr;
}

/**
 * Dispatch a message to every configured channel. Never throws.
 * Returns per-channel ok/error for the test endpoint.
 */
export async function dispatch(
  msg: NotifyMessage,
): Promise<{ id: string; ok: boolean; ms: number; error?: string }[]> {
  const channels = enabledChannels();
  if (channels.length === 0) return [];
  if (!takeToken(Date.now())) {
    return channels.map((c) => ({ id: c.id, ok: false, ms: 0, error: "rate-limited" }));
  }

  const results = await Promise.allSettled(
    channels.map(async (c) => {
      const t0 = Date.now();
      await sendWithRetry(c, msg);
      return { id: c.id, ms: Date.now() - t0 };
    }),
  );

  return results.map((r, i) => {
    const id = channels[i].id;
    if (r.status === "fulfilled") return { id, ok: true, ms: r.value.ms };
    return { id, ok: false, ms: 0, error: r.reason instanceof Error ? r.reason.message : String(r.reason) };
  });
}

/** Send a test message through one channel (or all configured). */
export async function sendTest(channelId?: string) {
  const msg: NotifyMessage = {
    level: "warn",
    kind: "test",
    title: "Violet Monitoring — test alert",
    body: "If you can read this, notifications are wired up correctly. ✅",
  };
  if (!channelId) return dispatch(msg);

  const channel = CHANNELS.find((c) => c.id === channelId);
  if (!channel) return [{ id: channelId, ok: false, ms: 0, error: "unknown channel" }];
  if (!channel.isConfigured()) return [{ id: channelId, ok: false, ms: 0, error: "not configured" }];
  const t0 = Date.now();
  try {
    await sendWithRetry(channel, msg);
    return [{ id: channelId, ok: true, ms: Date.now() - t0 }];
  } catch (err) {
    return [{ id: channelId, ok: false, ms: 0, error: err instanceof Error ? err.message : String(err) }];
  }
}

/** Per-channel status for the settings UI. Never exposes secret values. */
export function channelStatuses(): ChannelStatus[] {
  return CHANNELS.map((c) => {
    const st = statusFor(c.id);
    let configured = false;
    try {
      configured = c.isConfigured();
    } catch {
      configured = false;
    }
    return {
      id: c.id,
      label: c.label,
      configured,
      lastOk: st.lastOk,
      lastError: st.lastError,
      lastErrorMessage: st.lastErrorMessage,
    };
  });
}
