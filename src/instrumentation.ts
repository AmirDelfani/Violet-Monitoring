/**
 * Next.js instrumentation entry. `register()` runs once when a server instance
 * starts. We use it to launch the in-process metrics watcher and the Telegram
 * file bot.
 *
 * Shared guards (each prevents a real failure mode):
 *  1. NEXT_RUNTIME must be "nodejs" — register() also fires in the edge runtime,
 *     where node:fs / node:child_process / timers don't belong.
 *  2. NEXT_PHASE must not be the production-build phase — register() can run
 *     during `next build`; we must not start polling or fork smartctl then.
 *
 * Then, per subsystem:
 *  - Watcher: gated by VIOLET_WATCHER (master opt-out).
 *  - Telegram bot: always started (a cheap singleton that idles until the bot
 *    is enabled + configured in Settings); independent of the watcher.
 *
 * All node-only code lives behind dynamic imports AFTER the guards, so it never
 * gets bundled into the edge runtime. Startup is fire-and-forget so it can't
 * delay the server becoming ready; each subsystem is a globalThis singleton.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  if ((process.env.VIOLET_WATCHER || "on").toLowerCase() !== "off") {
    try {
      const { startWatcher } = await import("./lib/watch/runtime");
      await startWatcher();
    } catch (err) {
      console.warn("[violet-watcher] failed to start:", err instanceof Error ? err.message : err);
    }
  }

  try {
    const { startTelegramBot } = await import("./lib/notify/telegram-bot");
    startTelegramBot();
  } catch (err) {
    console.warn("[violet-telegram-bot] failed to start:", err instanceof Error ? err.message : err);
  }
}
