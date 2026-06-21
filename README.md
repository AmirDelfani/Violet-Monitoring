# Violet Monitoring

A self-contained, real-time Linux server monitoring and lightweight
administration stack: a polished **Next.js + React + Tailwind** dashboard plus
a bundled, low-memory metrics **agent**. Everything runs from this repository;
no cloud account or hosted monitoring service is required.

The dashboard never talks to the agent directly — Next.js API routes
(`/api/agent/*`) proxy and normalize the agent's responses, so the UI is
decoupled from the backend and the same code works against either the live
agent or the built-in synthetic backend.

## Quick start

```bash
./run.sh            # interactive menu (dev / docker / production)
```

Or pick a mode directly:

```bash
./run.sh dev        # synthetic data, no backend needed   → localhost:3000
./run.sh docker     # full stack: dashboard + agent        → localhost:3000
VIOLET_AGENT_URL=http://your-server:19999 ./run.sh prod
```

See **[DEPLOYMENT.md](./DEPLOYMENT.md)** for the full guide.

## Using a GitHub checkout or source ZIP

A source download is intentionally small — usually only a few hundred KB.
GitHub repositories should contain source code and lockfiles, not generated or
machine-specific data. The following are deliberately excluded:

- `node_modules/` — restored from `package-lock.json`
- `.next/`, `out/`, and `build/` — generated build output
- `.git/` — repository history and local Git metadata
- `.env` and `.env.local` — private deployment settings and secrets
- logs, caches, uploaded files, and persisted runtime state

After cloning or extracting the project, restore and verify it with:

```bash
npm ci
npm run lint
npm run build
```

`npm ci` recreates `node_modules/`; `npm run build` recreates `.next/`. For
Docker deployment, `./run.sh docker` performs dependency installation and the
production build inside the image, so a host-side `npm ci` is optional.

Copy `.env.example` to `.env.local` for local Node development or to `.env` for
Docker, then replace placeholders with your own values. Never commit either
private environment file.

> GitHub does not unpack a ZIP uploaded as a repository file. Extract the ZIP
> first, then upload or commit the extracted files. A sanitized source archive
> without `.git/` should be initialized as a new repository rather than mixed
> with unrelated Git history.

## Stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS v4** with a runtime theme system (dark/light + accent colors)
- **Recharts** for charts, **Motion** (Framer Motion) for animation
- **SWR** for client polling, tuned to stay light on small servers
- A bundled metrics **agent** as the backend

## Features

- Sections: **Overview**, **Resources** (CPU / Memory / Storage / Network),
  **Projects**, **Files**, **Alerts**, and **Settings**
- Live charts (CPU incl. per-core, memory, network, disk I/O, load), animated
  stat cards with gauges, and a per-mount storage panel
- **Per-project monitoring** for `/opt` folders, with Docker services grouped
  under collapsible project rows
- A protected **file manager** for browsing, uploading to, downloading from,
  and deleting paths under the configured files root; folders and multi-select
  downloads are streamed as `.tar.gz`
- **Anomaly detection** — each signal learns its normal range (EWMA + z-score)
  and flags abnormal behavior without a fixed threshold
- **Notifications that reach you when away** — a server-side watcher pushes to
  ntfy / webhook (Slack, Discord) / Telegram on alert edges, with cooldown
- **SMART disk-health** warnings (predicted drive failure)
- Threshold-based **alerts** with a live alert bar + dedicated Alerts view
- Optional access-code login with signed, expiring sessions
- **Settings**: site-wide theme (dark/light) and accent color, persisted
- One-command **Docker** deployment with a low-memory agent profile, internal
  networking, no telemetry, and no cloud dependency

## Connecting a live agent

Set the backend URL and the UI switches to live data — no code changes:

```bash
# .env.local
VIOLET_AGENT_URL=http://localhost:19999
```

The header badge shows `LIVE` vs `MOCK DATA` so you always know the source.

## Architecture

```
Browser ──> Next.js route handlers (agent, alerts, auth, files)
                     │
                     ├── VIOLET_AGENT_URL set ──> live agent  /api/v1/*
                     └── unset / "mock"       ──> in-process synthetic backend
```

- `src/lib/agent/` — backend access (config, mock, server client, types)
- `src/lib/watch/` — anomaly detection, thresholds, incidents, and persistence
- `src/lib/notify/` — ntfy, webhook, and Telegram delivery
- `src/lib/files/` — path-contained server file access
- `src/lib/theme.tsx` — global theme provider (mode + accent)
- `src/lib/metrics.ts` — metric catalog, time ranges, thresholds
- `src/components/` — dashboard shell + UI components
- `src/app/` — routes per section + `/api/agent/*` handlers
- `violet-agent/` — the bundled metrics agent image + config

## Security model

- The metrics agent is reachable only from the internal Docker network.
- File operations are confined to `VIOLET_FILES_ROOT` with lexical and
  symlink-aware containment checks.
- Authentication is enabled by setting `VIOLET_AUTH_CODE`; sessions are signed
  and stateless.
- Secrets belong in `.env`, which is ignored. Copy `.env.example` when setting
  up a deployment and never commit the resulting `.env` file.
