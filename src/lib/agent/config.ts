/**
 * Backend selection.
 *
 * - VIOLET_AGENT_URL unset / "mock"  → synthetic backend (used for local dev in this
 *   sandbox, where a real the Violet agent agent can't run persistently).
 * - VIOLET_AGENT_URL=http://host:19999 → proxy to a live the Violet agent agent.
 *
 * Switching between the two requires no code changes — only this env var.
 */

const raw = process.env.VIOLET_AGENT_URL?.trim();

export const USE_MOCK = !raw || raw.toLowerCase() === "mock";

/** Base URL of the live the Violet agent agent (no trailing slash). Empty in mock mode. */
export const AGENT_BASE_URL = USE_MOCK ? "" : raw!.replace(/\/+$/, "");

export const DATA_SOURCE = USE_MOCK ? "mock" : "live";
