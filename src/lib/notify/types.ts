/** Notification channel contract. Channels are stateless; the dispatcher owns
 *  retry, timeout, and status tracking. */

import type { AlertLevel } from "../alerts";

export interface NotifyMessage {
  level: AlertLevel;
  title: string;
  body: string;
  /** "fired" | "escalated" | "resolved" | "test" — affects framing/emoji. */
  kind: string;
}

export interface NotifyChannel {
  id: string;
  label: string;
  /** True when the required env config is present. */
  isConfigured(): boolean;
  /** Deliver the message; throw on failure (dispatcher handles retry). */
  send(msg: NotifyMessage): Promise<void>;
}

export interface ChannelStatus {
  id: string;
  label: string;
  configured: boolean;
  lastOk: number | null;
  lastError: number | null;
  lastErrorMessage: string | null;
}

export type NotifyLevel = "warn" | "crit";

/**
 * Editable view of a channel's config for the settings UI. Secret field values
 * are never echoed back (only `present`/`fromEnv` flags); non-secret values are
 * the stored UI override (empty string when none, so the form can pre-fill).
 */
export interface ChannelConfigView {
  id: string;
  label: string;
  /** Stored UI-override values for non-secret fields ("" when unset/secret). */
  values: Record<string, string>;
  /** Whether an effective value exists (UI override OR env) per field. */
  present: Record<string, boolean>;
  /** Whether the effective value currently comes from env (no UI override). */
  fromEnv: Record<string, boolean>;
  /** Telegram only: interactive file-command bot enabled (effective). */
  commands?: boolean;
}

export interface NotifyConfigView {
  minLevel: NotifyLevel;
  minLevelFromEnv: boolean;
  channels: ChannelConfigView[];
}

/**
 * Partial update from the settings UI. Per string field: omit = keep,
 * "" = clear the override (fall back to env), non-empty = set the override.
 */
export interface NotifyConfigUpdate {
  minLevel?: NotifyLevel;
  ntfy?: { url?: string; topic?: string; token?: string };
  telegram?: { botToken?: string; chatId?: string; commands?: boolean };
  webhook?: { url?: string; format?: string };
}
