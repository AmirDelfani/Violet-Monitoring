import type { NotifyChannel, NotifyMessage } from "../types";
import { resolveTelegram } from "../config-store";

/** Telegram Bot API channel. Needs a bot token and a chat id. Config comes from
 *  the settings UI (persisted) with env vars as a fallback. */
export const telegramChannel: NotifyChannel = {
  id: "telegram",
  label: "Telegram",
  isConfigured() {
    const t = resolveTelegram();
    return !!t.botToken && !!t.chatId;
  },
  async send(msg: NotifyMessage) {
    const { botToken, chatId } = resolveTelegram();
    const emoji = msg.kind === "resolved" ? "✅" : msg.level === "crit" ? "🚨" : "⚠️";
    const text = `${emoji} *${escapeMd(msg.title)}*\n${escapeMd(msg.body)}`;

    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "Markdown" }),
    });
    if (!res.ok) throw new Error(`telegram HTTP ${res.status}`);
  },
};

function escapeMd(s: string): string {
  return s.replace(/([*_`\[])/g, "\\$1");
}
