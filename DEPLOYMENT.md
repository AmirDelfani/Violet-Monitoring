# Deploying Violet Monitoring

A self-contained dashboard **plus** the metrics agent that monitors the host —
nothing external to sign up for. This guide takes you from a fresh copy of the
project to a running, password-protected dashboard, and is written so a person
**or an automated agent** can follow it top to bottom.

> **If you are an automated agent:** execute the **Runbook** below in order.
> Steps needing a human choice are marked **🧑 ASK OPERATOR** — stop and ask,
> don't guess (especially the access code and the domain). Confirm each **✅**
> checkpoint before moving on. Don't invent secrets silently: when you generate
> the access code, print it back to the operator.

**Assumptions for the main path:**

- A **Linux server** — the bundled agent reads host `/proc` and `/sys`, so full
  host metrics need Linux (it runs elsewhere but reports little).
- **Docker** with the Compose plugin, **v2.24 or newer**.
- The project copied to **`/opt/Violet-Monitoring`** (any path works; this guide
  uses that one).

Other ways to run it (no Docker, or against an agent you already operate) are in
[Other run modes](#other-run-modes).

---

## About the source package

A GitHub checkout or release ZIP for Violet Monitoring is expected to be small
(often only a few hundred KB). It contains the application source,
configuration templates, documentation, and `package-lock.json`. It does not
contain generated, private, or machine-specific content:

- `node_modules/` is not shipped; `npm ci` restores exact dependencies from the
  lockfile.
- `.next/`, `out/`, and `build/` are not shipped; `npm run build` regenerates
  production output.
- `.git/` is not part of a sanitized release ZIP.
- `.env` and `.env.local` are excluded because they may contain access codes,
  tokens, domains, chat IDs, and server addresses. Only `.env.example` is safe
  to publish.
- Logs, caches, uploaded files, alert state, and other runtime data are not
  source files and are excluded.

For a downloaded ZIP, extract it before continuing — GitHub does not unpack a
ZIP that is uploaded as a repository file:

```bash
unzip Violet-Monitoring-github-ready.zip
cd Violet-Monitoring
```

For a local Node verification or non-Docker run:

```bash
npm ci
npm run lint
npm run build
```

For the recommended Docker path, host-side dependencies are unnecessary:
Docker installs them and builds the application inside the image. Copy
`.env.example` to `.env`, replace placeholders with your own values, and never
commit the resulting `.env` file.

If the source package has no `.git/` directory, initialize it as a fresh
repository before pushing to GitHub. Do not combine it with unrelated or
private Git history.

---

## Runbook (do this in order)

### Step 0 — Check prerequisites

```bash
docker --version
docker compose version      # must print v2.24.0 or newer
```

- If `docker compose` is missing or older than 2.24, install/upgrade Docker
  (the Compose plugin ships with it).
- Run Docker as root or as a user in the `docker` group (otherwise prefix
  commands with `sudo`).
- **Ports:** TCP **3000** must be free (HTTP). For HTTPS, **80** and **443**
  must also be free *and* reachable from the internet.

**✅** `docker compose version` shows ≥ 2.24.

For the **Projects** page to group Docker services under their real
`/opt/<project>` folders, record the Docker socket group id. The Compose file
uses it to let the non-root dashboard container read Docker labels:

```bash
DOCKER_GID=$(stat -c '%g' /var/run/docker.sock 2>/dev/null || echo 0)
echo "Docker socket group id: $DOCKER_GID"
```

### Step 1 — Put the code in place

```bash
cd /opt/Violet-Monitoring     # the project folder
chmod +x run.sh
```

**✅** `ls run.sh docker-compose.yml Dockerfile` lists all three.

### Step 2 — Decide settings and write `.env`

Every optional setting is read from a single git-ignored **`.env`** file next to
`docker-compose.yml`. (Compose loads it into the dashboard container and uses it
for substitutions.) You only need two decisions to start.

**🧑 ASK OPERATOR — set an access code.** The panel should require a login.
Generate a strong code and give it to the operator (they will type it to log in):

```bash
CODE=$(openssl rand -base64 24)
echo "VIOLET ACCESS CODE (save this, you'll log in with it): $CODE"
```

**🧑 ASK OPERATOR — HTTPS or HTTP?** Is there a domain (e.g.
`monitor.example.com`) whose DNS **A record already points at this server's
public IP**?

- **Yes** → you'll use **HTTPS** (Step 3B). Put the domain in `.env`.
- **No** → **HTTP** (Step 3A). The access code still protects the panel; for safe
  remote access without opening ports, see [Tailscale](#no-domain-tailscale).

Write the file:

```bash
DOCKER_GID=${DOCKER_GID:-$(stat -c '%g' /var/run/docker.sock 2>/dev/null || echo 0)}

cat > .env <<EOF
# --- required: gate the panel behind a login --------------------------------
VIOLET_AUTH_CODE=$CODE

# --- lets the Projects page read Docker labels from /var/run/docker.sock ----
DOCKER_GID=$DOCKER_GID

# --- only if you chose HTTPS (Step 3B): your domain -------------------------
# VIOLET_DOMAIN=monitor.example.com
EOF
chmod 600 .env
```

Notifications and the Telegram bot are easiest to set up later in the **Settings**
UI, so leave them out for now. The full list of keys is in
[Environment variables](#environment-variables-complete) and `.env.example`.

**✅** `.env` exists and contains `VIOLET_AUTH_CODE` and `DOCKER_GID`.

### Step 3 — Start it

Pick **one** based on Step 2.

**3A — HTTP (no domain):**

```bash
./run.sh docker
```

Brings up two containers — the dashboard (host port **3000**) and the bundled
agent (internal-only). Open `http://<server-ip>:3000`.

**3B — HTTPS (with a domain):**

```bash
./run.sh https
# (reads VIOLET_DOMAIN from .env; or: VIOLET_DOMAIN=monitor.example.com ./run.sh https)
```

Adds a Caddy reverse proxy that fetches a Let's Encrypt certificate
automatically and serves on **443**; the dashboard's own port is no longer
published to the host, so HTTPS becomes the only way in. Open
`https://monitor.example.com`.

> The first run builds the images — a few minutes. The TLS certificate only
> issues once DNS resolves to this server and 80/443 are open; until then Caddy
> retries (watch `./run.sh logs`).

### Step 4 — Verify

```bash
docker compose ps     # both services up; "violet-agent" should become healthy
```

**HTTP mode:**

```bash
curl -s -o /dev/null -w 'home: %{http_code}\n' http://localhost:3000/
curl -s -o /dev/null -w 'api : %{http_code}\n' http://localhost:3000/api/agent/info
```

- `home: 307` (redirect to `/login`) and `api : 401` mean the **access code is
  protecting the panel**. ✅

**HTTPS mode** (from any machine):

```bash
curl -sI https://monitor.example.com/ | head -1     # 307, with a valid cert (no -k)
```

Then open the URL in a browser, **log in with the access code**, and confirm the
header badge reads **LIVE** (not `MOCK DATA`) — that means the dashboard is
reading the bundled agent.

**LIVE data sanity checks** (run on the server in HTTP mode; for HTTPS replace
`BASE` with `https://monitor.example.com` and run from any machine):

```bash
WEB_PORT_VALUE=$(sed -n 's/^WEB_PORT=//p' .env | tail -1)
BASE="http://localhost:${WEB_PORT_VALUE:-3000}"
CODE=$(sed -n 's/^VIOLET_AUTH_CODE=//p' .env | tail -1)
JAR=$(mktemp)

curl -s -c "$JAR" -H 'content-type: application/json' \
  -d "{\"code\":\"$CODE\"}" "$BASE/api/auth/login" >/dev/null

curl -s -b "$JAR" -o /tmp/violet-disk-chart.json -w 'disk chart: %{http_code}\n' \
  "$BASE/api/agent/data?chart=disk_space._&after=-300&points=5"
curl -s -b "$JAR" -o /tmp/violet-disks.json -w 'disks     : %{http_code}\n' \
  "$BASE/api/agent/disks"
curl -s -b "$JAR" -o /tmp/violet-projects.json -w 'projects  : %{http_code}\n' \
  "$BASE/api/agent/projects"

python3 - <<'PY'
import json
disk = json.load(open("/tmp/violet-disk-chart.json"))
disks = json.load(open("/tmp/violet-disks.json"))
projects = json.load(open("/tmp/violet-projects.json"))
assert "used" in disk["latest"] and "avail" in disk["latest"], disk
assert disks and disks[0]["totalBytes"] > 0, disks
assert projects and any(p["name"] == "Violet-Monitoring" for p in projects), projects
violet = next(p for p in projects if p["name"] == "Violet-Monitoring")
children = {c["name"] for c in violet.get("children", [])}
assert {"violet-web", "violet-agent"} <= children, violet
print("live disk + project grouping OK")
PY

rm -f "$JAR" /tmp/violet-disk-chart.json /tmp/violet-disks.json /tmp/violet-projects.json
```

- `disk chart: 200` means the dashboard's compatibility alias for
  `disk_space._` is working even when the live agent exposes root as
  `disk_space./`.
- `projects: 200` plus `live disk + project grouping OK` means `/opt` folders
  are visible and Docker services are grouped under their project folder.

**✅** You can log in, the badge says **LIVE**, disk is non-zero, Storage →
Disk space renders, and Projects contains `Violet-Monitoring` with
`violet-web` + `violet-agent` underneath. Deployment is done.

> Badge stuck on **MOCK DATA**? The agent isn't healthy/reachable yet — check
> `./run.sh logs` for the `violet-agent` service (see [Troubleshooting](#troubleshooting)).

### Step 5 — (Optional) notifications and Telegram bot

Log in → **Settings → Notifications** to add ntfy / webhook / Telegram and click
**Send test**. To drive the files area from Telegram, fill the bot token + your
chat ID and enable **Interactive file bot** (see [Telegram file
bot](#telegram-file-bot)). The stock Docker stack should already show real
`/opt` folders and Docker services on the **Projects** page; see
[Per-project monitoring](#per-project-monitoring) if you customize Compose or
need to troubleshoot grouping.

---

## Operating it

```bash
./run.sh logs     # tail logs (dashboard + agent + caddy)
./run.sh stop     # stop everything
./run.sh docker   # start again (HTTP)        — or: ./run.sh https
```

**Update to a newer version of the code:**

```bash
cd /opt/Violet-Monitoring
# replace the project files with the new version, keeping your .env
./run.sh stop
./run.sh docker          # or ./run.sh https — rebuilds the image
```

Your `.env`, learned alert baselines, and UI-entered notification config all
persist — they live in `.env` and Docker **named volumes**, not in the image.
In the stock Docker stack, the Files tab writes to host `/opt`, so uploads live
beside the real projects and also survive image rebuilds.

**Change the access code:** edit `VIOLET_AUTH_CODE` in `.env`, then
`./run.sh stop && ./run.sh docker`. Rotating it logs everyone out.

**Back up the data:** persistent state lives in `violet-state` (alert baselines
and saved notification config), plus your `.env`. Files tab uploads live in host
`/opt` by default (`VIOLET_FILES_HOST_PATH` if customized). The legacy
`violet-files` volume is only used if you set `VIOLET_FILES_ROOT` back to
`/app/.violet-files`. List volumes with `docker volume ls`; back one up with:

```bash
docker run --rm -v violet-monitoring_violet-state:/d -v "$PWD":/b \
  alpine tar czf /b/state-backup.tgz -C /d .
```

**Remove everything, including data:**

```bash
docker compose -f docker-compose.yml -f docker-compose.https.yml down -v
```

(`-v` also deletes the named volumes. Drop it to keep your data.)

---

## Environment variables (complete)

All optional unless noted. For **Docker** modes put them in **`.env`**; for the
**Node** modes (`dev` / `prod`) put them in **`.env.local`**. Both are
git-ignored. In the Docker stack, `VIOLET_AGENT_URL`, `VIOLET_STATE_DIR`,
`PROJECTS_ROOT`, and `DOCKER_SOCKET` are pinned by `docker-compose.yml` and
can't be overridden from `.env`; `DOCKER_GID` is read from `.env` for
`group_add`.

**Core**

| Variable | Default | Meaning |
|----------|---------|---------|
| `VIOLET_AGENT_URL` | `mock` | `mock` = synthetic data; otherwise an agent base URL. Pinned to the bundled agent in the Docker stack. |
| `WEB_PORT` | `3000` | Host port for the dashboard (HTTP mode; ignored under HTTPS). |
| `MONITOR_HOSTNAME` | `violet-host` | Hostname label for the bundled agent. |
| `PROJECTS_ROOT` | `/opt` (Node), `/host/opt` (Docker) | Directory the **Projects** page attributes usage to. Docker mounts host `/opt` at `/host/opt`. |
| `DOCKER_SOCKET` | `/var/run/docker.sock` | Docker API socket used to group containers under `/opt/<project>` folders. Pinned in Docker. |
| `DOCKER_GID` | `0` fallback | Host group id for `/var/run/docker.sock`; set in `.env` with `stat -c '%g' /var/run/docker.sock` when running the web container as a non-root user. |
| `WEB_USER` | `0:0` (Docker) | User for the web container. Default root lets the Files tab write to host `/opt`; set `1001:1001` only if that UID has write access to the mounted files root. |

**Access / login**

| Variable | Default | Meaning |
|----------|---------|---------|
| `VIOLET_AUTH_CODE` | _(unset)_ | Set ⇒ a login is required. Unset ⇒ open (UI shows an "unprotected" banner). |
| `VIOLET_SESSION_SECRET` | derived from the code | Cookie-signing key. Set it to keep sessions valid when you rotate the code. |
| `VIOLET_SESSION_TTL_H` | `168` | Session lifetime in hours (7 days). |

**HTTPS**

| Variable | Default | Meaning |
|----------|---------|---------|
| `VIOLET_DOMAIN` | _(unset)_ | Domain for the Caddy HTTPS overlay (`./run.sh https`). |

**Watcher / alerts**

| Variable | Default | Meaning |
|----------|---------|---------|
| `VIOLET_WATCHER` | `on` | `off` disables the in-process alert watcher. |
| `VIOLET_WATCH_INTERVAL_MS` | `10000` | Metrics poll cadence (raise to 30000 on 1 vCPU). |
| `VIOLET_WATCH_WARMUP` | `30` | Ticks of baseline learning before anomalies can fire. |
| `VIOLET_WATCH_Z_WARN` / `_Z_CRIT` | `3.5` / `5` | Anomaly thresholds (std-devs from normal). |
| `VIOLET_WATCH_COOLDOWN_MS` | `1800000` | Min gap between repeat notifications (30 min). |
| `VIOLET_NOTIFY_MIN_LEVEL` | `warn` | `warn` pages on warnings + criticals; `crit` only on criticals. |
| `VIOLET_STATE_DIR` | `/app/.violet-state` (Docker) | Where alert state + saved config persist. Unset on Node = memory only. |

**Notifications**

| Variable | Default | Meaning |
|----------|---------|---------|
| `NTFY_TOPIC` / `NTFY_URL` / `NTFY_TOKEN` | — / `https://ntfy.sh` / — | ntfy push (phone). |
| `ALERT_WEBHOOK_URL` / `ALERT_WEBHOOK_FORMAT` | — / `auto` | Slack / Discord / custom webhook. |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | — | Telegram alerts + file bot. |
| `VIOLET_TELEGRAM_BOT` | _(off)_ | `on` enables the interactive file bot (also toggleable in Settings). |
| `VIOLET_TELEGRAM_API_BASE` | `https://api.telegram.org` | Point at a self-hosted Bot API server to lift file-size caps. |

**Files / SMART**

| Variable | Default | Meaning |
|----------|---------|---------|
| `VIOLET_FILES_HOST_PATH` | `/opt` (Docker) | Host directory mounted into the web container for Projects + Files. |
| `VIOLET_FILES_ROOT` | `/host/opt` (Docker) | Container path the Files tab + Telegram bot can browse. |
| `VIOLET_FILES_PUBLIC_ROOT` | `/opt` (Docker) | Path prefix shown in the UI. `/opt/foo` maps to `/host/opt/foo` inside the container. |
| `VIOLET_FILES_MAX_MB` | `100` | Max upload size per file. |
| `VIOLET_SMART_INTERVAL_MS` | `3600000` | How often `smartctl` is polled (1h). |
| `VIOLET_SMART_FAKE` | _(unset)_ | `fail` / `ok` returns a synthetic drive (demo without a failing disk). |

The header badge always shows whether you're on **LIVE** or **MOCK DATA**.

---

## Other run modes

The full-stack Docker path above is recommended. Two alternatives:

**Dev preview (no backend, synthetic data)** — for UI work or a quick look:

```bash
./run.sh dev            # http://localhost:3000, badge shows MOCK DATA
```

**Production against an agent you already run** (Node, no Docker):

```bash
VIOLET_AGENT_URL=http://your-agent-host:19999 ./run.sh prod
```

This installs deps, `npm run build`s, and starts the optimized server. Put
settings in `.env.local`. Supervise `npm run start` with systemd / pm2 for a
long-lived service. Omit `VIOLET_AGENT_URL` and it falls back to mock data.

> **No domain? Tailscale.** <a id="no-domain-tailscale"></a> Install Tailscale on
> the server and your devices and reach the panel over the private tailnet — no
> open ports, encrypted, and `tailscale serve` can even add HTTPS. Keep
> `VIOLET_AUTH_CODE` set as a second layer. A **Cloudflare Tunnel** is another
> no-open-ports option that terminates HTTPS at Cloudflare.

---

## Tuned for small servers

The agent collects every 2 seconds and keeps one 256 MiB dbengine tier, which
retains the dashboard's 24-hour view without the RAM overhead of minute/hour
rollup tiers. Netdata ML, Netdata health checks, and collectors Violet does not
consume are disabled; Violet's own anomaly detector, thresholds, incidents,
SMART checks, and notifications remain active. The required `proc`,
`diskspace`, and `cgroups` collectors stay enabled for every dashboard and
Projects metric.

To reduce CPU further on a very constrained host, raise `update every` in
`violet-agent/agent.conf` (for example to `5`) and/or raise
`VIOLET_WATCH_INTERVAL_MS`. The dashboard pauses polling on hidden tabs and
backs off long time ranges automatically.

---

## Per-project monitoring

The **Projects** page shows one top-level row for each host directory under
`/opt` (or `PROJECTS_ROOT`). Docker services are nested under the matching
folder, so a deployed stack like `/opt/Violet-Monitoring` appears as:

```text
Violet-Monitoring
  violet-web
  violet-agent
```

How live attribution works:

- Folder rows come from the host project directory list and directory size.
- Service rows come from the Violet agent's live cgroup charts.
- Docker labels from `/var/run/docker.sock` map each container back to its
  Compose working directory (`/opt/<project>`).
- If Docker labels are unavailable, the dashboard falls back to matching the
  cgroup/container/image name against the `/opt` folder names.

The stock `docker-compose.yml` already includes the required mounts and
environment:

```yaml
    environment:
      - PROJECTS_ROOT=/host/opt
      - DOCKER_SOCKET=/var/run/docker.sock
      - VIOLET_FILES_ROOT=${VIOLET_FILES_ROOT:-/host/opt}
      - VIOLET_FILES_PUBLIC_ROOT=${VIOLET_FILES_PUBLIC_ROOT:-/opt}
    user: "${WEB_USER:-0:0}"
    volumes:
      - ${VIOLET_FILES_HOST_PATH:-/opt}:/host/opt:rw
      - /var/run/docker.sock:/var/run/docker.sock:ro
    group_add:
      - "${DOCKER_GID:-0}"
```

If you copy these settings into a custom Compose file, keep the `/host/opt`
mount path. Mounting host `/opt` over container `/opt` can hide runtime files in
some images; `/host/opt` avoids that. The `rw` mode and default `WEB_USER=0:0`
are what make uploads to `/opt` work from the Files tab.

If the Projects page shows folders but no service children, check the Docker
socket group id:

```bash
stat -c '%g %n' /var/run/docker.sock
grep '^DOCKER_GID=' .env
docker compose up -d --force-recreate web
```

`DOCKER_GID` in `.env` must match the socket group id. After recreating `web`,
`docker exec violet-web id` should list that group.

---

## Files tab

The Docker stack maps host `/opt` into the web container at `/host/opt`, then
shows it in the UI as `/opt`. In **Files**, type an address such as `/opt` or
`/opt/Violet-Monitoring` and click **Open**. Uploads go to the currently opened
address. Tick files or folders in the listing and click **Download selected**;
single files stream directly, while folders or multi-select downloads are
packaged as `.tar.gz`.

If you customize the files root, keep these three values aligned:

```env
VIOLET_FILES_HOST_PATH=/opt
VIOLET_FILES_ROOT=/host/opt
VIOLET_FILES_PUBLIC_ROOT=/opt
```

The public root is only a label/path prefix for the UI and bot. The actual
server-side guard is `VIOLET_FILES_ROOT`, and all file operations remain scoped
inside that directory.

---

## Alerts, anomaly detection & notifications

A server-side **watcher** runs in-process (started by `instrumentation.ts`) and
fires alerts even when no browser is open — so you're warned when away:

- **Threshold alerts** — CPU / memory / load crossing the limits in Settings.
- **Anomaly detection** — each signal learns its own normal range (EWMA +
  z-score); a sharp deviation raises an anomaly *without* a fixed limit.
- **SMART disk health** — warns on predicted drive failure (Linux + `smartctl`).

It's light (10s cadence). Disable with `VIOLET_WATCHER=off`.

### Getting notified

Set any subset of channels and the watcher pushes to them on alert edges (fire /
escalate / resolve), with cooldown to avoid spam. Configure them in
**Settings → Notifications** (saved to the `violet-state` volume) or in `.env`:

```bash
NTFY_TOPIC=my-violet-alerts                       # free phone push, easiest
ALERT_WEBHOOK_URL=https://hooks.slack.com/...     # Slack/Discord/custom
TELEGRAM_BOT_TOKEN=...                             # Telegram
TELEGRAM_CHAT_ID=...
```

Click **Send test** to confirm a channel reaches you. `VIOLET_NOTIFY_MIN_LEVEL`
(default `warn`) controls whether warnings page you or only criticals.

### Telegram file bot

With a Telegram bot configured, enable **Interactive file bot** in Settings →
Notifications (or `VIOLET_TELEGRAM_BOT=on`) to manage the files area from chat:

- `/ls [path]` — list a folder
- `/get <path>` — download a file
- send a file (an optional caption is the destination folder) — upload it

In Docker, paths like `/opt` are accepted because `VIOLET_FILES_PUBLIC_ROOT=/opt`
maps them to `VIOLET_FILES_ROOT=/host/opt`. Everything is still scoped to
`VIOLET_FILES_ROOT`, and **only your `TELEGRAM_CHAT_ID` is obeyed** — messages
from anyone else are ignored. Telegram caps bot uploads at 20 MB and `/get` at
50 MB; `VIOLET_TELEGRAM_API_BASE` (a self-hosted Bot API server) lifts those.
Single instance only — two pollers on one token clash.

> Get your numeric chat ID by messaging your bot, then opening
> `https://api.telegram.org/bot<token>/getUpdates` and reading `chat.id`
> (or message `@userinfobot`). Start a chat with your bot first.

### Trying alerts out

On the **Alerts** page (mock mode) use **Simulate an incident** — the synthetic
spike flows through the real detector, so you'll see the chart spike, an anomaly
fire, a notification dispatch (if configured), then auto-resolve. To demo SMART
without a failing disk, set `VIOLET_SMART_FAKE=fail`.

### Persistence

In the Docker stack, alert state, learned baselines, **and** UI-entered
notification config persist on the `violet-state` volume (`VIOLET_STATE_DIR` is
preset to `/app/.violet-state`). Files tab uploads persist in host `/opt` by
default. On the Node modes, set `VIOLET_STATE_DIR` yourself to persist across
restarts.

> Assumes a **single** server instance. Multiple replicas would each watch,
> notify, and poll Telegram (duplicate alerts; a getUpdates 409 for the bot).

---

## Troubleshooting

- **Badge says MOCK DATA when you expected LIVE** — the agent is unset or
  unreachable. In the Docker stack the dashboard uses `http://violet-agent:19999`;
  check `./run.sh logs` for the `violet-agent` service and that it became
  `healthy` in `docker compose ps`.
- **`web` starts before the agent is ready** — Compose waits for the agent's
  healthcheck; if it loops, inspect the `violet-agent` logs (needs the host
  mounts + `SYS_PTRACE`/`SYS_ADMIN` caps the compose grants).
- **`violet-agent` is unhealthy with `exec: "wget": executable file not found`**
  — newer `netdata/netdata:stable` images may not include `wget`. The
  healthcheck must use `curl -fsS http://localhost:19999/api/v1/info`; update
  `docker-compose.yml`, then `docker compose up -d --build`.
- **Disk space says `Backend unreachable` and mentions `disk_space._ → HTTP
  404`** — some live agents expose the root mount as `disk_space./`, not
  `disk_space._`. The dashboard must discover `disk.space` charts and alias
  `disk_space._` to the first live disk-space chart. Verify with the Step 4
  `disk chart` sanity check; if it still 404s, make sure the latest code was
  copied and `web` was rebuilt.
- **Overview Disk is stuck at `0%`** — first check the same `disk_space._`
  sanity endpoint. It should return `latest.used`, `latest.avail`, and usually
  `latest.reserved_for_root`. If it returns `200` but the UI is stale, hard
  refresh the browser tab after rebuilding `web`.
- **Projects page lists no `/opt` folders** — the `web` service must mount host
  `/opt` at `/host/opt` and set `PROJECTS_ROOT=/host/opt`. Confirm with
  `docker exec violet-web test -d /host/opt/Violet-Monitoring`.
- **Projects page lists folders but no services under them** — the `web` service
  must read Docker labels from `/var/run/docker.sock`. Set `DOCKER_GID` in
  `.env` to `stat -c '%g' /var/run/docker.sock`, recreate `web`, and confirm
  `docker exec violet-web id` includes that group.
- **Files tab cannot upload to `/opt`** — confirm
  `docker compose config | grep -E 'VIOLET_FILES_ROOT|VIOLET_FILES_PUBLIC_ROOT|/host/opt'`
  shows `/host/opt`, `/opt`, and an `rw` mount. The default `WEB_USER=0:0` lets
  the web container write to root-owned host `/opt`; if you override it, grant
  that UID write access first.
- **`env_file`/`!reset` errors** — your Docker Compose is older than v2.24;
  upgrade Docker.
- **Port already in use** — set `WEB_PORT` to a free port (HTTP mode).
- **HTTPS cert won't issue** — the domain's DNS must resolve to this server and
  ports 80+443 must be open to the internet before Caddy can complete the ACME
  challenge. Watch `./run.sh logs` for the `caddy` service.
- **Stuck at the login screen** — that's `VIOLET_AUTH_CODE` working. Enter the
  code; forgot it? Change the env var and restart (rotating it logs everyone
  out). Remove it entirely to reopen the panel.
- **macOS / non-Linux host** — the agent collects little there; deploy on Linux
  for full coverage.

---

## What's where

```
docker-compose.yml        full stack (web + violet-agent), .env + persistent volumes
docker-compose.https.yml  overlay: Caddy reverse proxy with automatic HTTPS
Caddyfile                 Caddy config (TLS + reverse proxy to the dashboard)
Dockerfile                production image for the dashboard
violet-agent/             the bundled metrics agent (image + config)
run.sh                    helper: dev | docker | https | prod | stop | logs
.env.example              every supported environment variable, documented
src/lib/agent/            backend client + mock + types
src/lib/watch/            server-side watcher: detector, alert state machine, SMART
src/lib/notify/           channels (ntfy/webhook/Telegram) + the Telegram file bot
src/lib/auth.ts           secret-code session signing/verification
src/proxy.ts              auth gate (Next 16 proxy; redirects/401s until logged in)
src/instrumentation.ts    starts the watcher + Telegram bot on server boot
src/app/login/            the login page
src/app/api/auth/         login / logout / me endpoints
src/app/                  routes (overview, cpu, memory, network, storage, projects, alerts, settings)
```
