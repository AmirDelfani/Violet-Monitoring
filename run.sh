#!/usr/bin/env bash
#
# Violet Monitoring — one-stop run/deploy script.
#
#   ./run.sh            interactive menu
#   ./run.sh dev        local dev with synthetic data (no backend needed)
#   ./run.sh docker     full stack (dashboard + agent) via Docker Compose
#   ./run.sh https      full stack + Caddy reverse proxy (automatic HTTPS)
#   ./run.sh prod       production build + start (connect to a Violet agent)
#   ./run.sh stop       stop the Docker stack
#   ./run.sh help       show this help
#
# See DEPLOYMENT.md for the full guide.

set -euo pipefail
cd "$(dirname "$0")"

# ---- pretty output -------------------------------------------------------
if [ -t 1 ]; then
  B="\033[1m"; DIM="\033[2m"; G="\033[32m"; Y="\033[33m"; C="\033[36m"; R="\033[31m"; X="\033[0m"
else
  B=""; DIM=""; G=""; Y=""; C=""; R=""; X=""
fi
say()  { printf "${C}▸${X} %s\n" "$1"; }
ok()   { printf "${G}✓${X} %s\n" "$1"; }
warn() { printf "${Y}!${X} %s\n" "$1"; }
err()  { printf "${R}✗ %s${X}\n" "$1" >&2; }
have() { command -v "$1" >/dev/null 2>&1; }

WEB_PORT="${WEB_PORT:-3000}"

require_node() {
  if ! have node; then err "Node.js is not installed. Install Node 20+ from https://nodejs.org"; exit 1; fi
  local major; major="$(node -p 'process.versions.node.split(".")[0]')"
  if [ "$major" -lt 18 ]; then err "Node 18+ required (found $(node -v))."; exit 1; fi
}

compose() {
  if have docker && docker compose version >/dev/null 2>&1; then docker compose "$@";
  elif have docker-compose; then docker-compose "$@";
  else err "Docker Compose not found. Install Docker Desktop or the docker compose plugin."; exit 1; fi
}

# ---- modes ---------------------------------------------------------------
run_dev() {
  require_node
  say "Installing dependencies…"; npm install
  if [ ! -f .env.local ]; then printf 'VIOLET_AGENT_URL=mock\n' > .env.local; ok "Created .env.local (mock backend)"; fi
  ok "Starting dev server (synthetic data) on http://localhost:${WEB_PORT}"
  PORT="$WEB_PORT" npm run dev
}

run_prod() {
  require_node
  if [ -z "${VIOLET_AGENT_URL:-}" ]; then
    warn "VIOLET_AGENT_URL is not set — the app will use synthetic (mock) data."
    warn "To use a real agent: VIOLET_AGENT_URL=http://your-server:19999 ./run.sh prod"
    export VIOLET_AGENT_URL="mock"
  else
    ok "Using Violet agent: ${VIOLET_AGENT_URL}"
  fi
  say "Installing dependencies…"; npm install
  say "Building…"; npm run build
  ok "Starting production server on http://localhost:${WEB_PORT}"
  PORT="$WEB_PORT" VIOLET_AGENT_URL="$VIOLET_AGENT_URL" npm run start
}

run_docker() {
  if ! have docker; then err "Docker is not installed. Get it from https://docs.docker.com/get-docker/"; exit 1; fi
  say "Building and starting the full stack (dashboard + agent)…"
  WEB_PORT="$WEB_PORT" compose up -d --build
  echo
  ok "Up! Dashboard:  http://localhost:${WEB_PORT}"
  echo -e "${DIM}  Logs:  ./run.sh logs    Stop:  ./run.sh stop${X}"
}

run_https() {
  if ! have docker; then err "Docker is not installed. Get it from https://docs.docker.com/get-docker/"; exit 1; fi
  # Fall back to .env (Compose reads it too) so the domain can live in either place.
  if [ -z "${VIOLET_DOMAIN:-}" ] && [ -f .env ]; then
    VIOLET_DOMAIN="$(grep -E '^[[:space:]]*VIOLET_DOMAIN=' .env | tail -1 | cut -d= -f2-)"
    VIOLET_DOMAIN="${VIOLET_DOMAIN%\"}"; VIOLET_DOMAIN="${VIOLET_DOMAIN#\"}"  # strip optional quotes
    VIOLET_DOMAIN="${VIOLET_DOMAIN//[$'\r\n ']/}"                            # strip CR/space
  fi
  if [ -z "${VIOLET_DOMAIN:-}" ]; then
    err "VIOLET_DOMAIN is not set."
    echo "  Point your domain's DNS A record at this server, then run:"
    echo "    VIOLET_DOMAIN=monitor.example.com ./run.sh https"
    echo "  (or put VIOLET_DOMAIN=... in a .env file beside docker-compose.yml)"
    echo "  Set an access code too (recommended): add VIOLET_AUTH_CODE=... to .env"
    exit 1
  fi
  say "Starting full stack + Caddy (automatic HTTPS for ${VIOLET_DOMAIN})…"
  VIOLET_DOMAIN="$VIOLET_DOMAIN" compose -f docker-compose.yml -f docker-compose.https.yml up -d --build
  echo
  ok "Up! Dashboard:  https://${VIOLET_DOMAIN}"
  warn "Certificate issues only once ${VIOLET_DOMAIN}'s DNS points here and ports 80+443 are open."
  echo -e "${DIM}  Logs:  ./run.sh logs    Stop:  ./run.sh stop${X}"
}

# Tear down / tail both the base stack and the HTTPS overlay (harmless if the
# overlay was never started). VIOLET_DOMAIN gets a dummy default so the
# overlay's required-var guard doesn't trip on these read-only commands.
HTTPS_OVERLAY=(-f docker-compose.yml -f docker-compose.https.yml)
stop_docker() { say "Stopping stack…"; VIOLET_DOMAIN="${VIOLET_DOMAIN:-localhost}" compose "${HTTPS_OVERLAY[@]}" down; ok "Stopped."; }
logs_docker() { VIOLET_DOMAIN="${VIOLET_DOMAIN:-localhost}" compose "${HTTPS_OVERLAY[@]}" logs -f --tail=80; }

usage() {
  sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
}

menu() {
  echo -e "${B}Violet Monitoring${X} — how do you want to run it?\n"
  echo "  1) Dev preview      (synthetic data, no backend)        ${DIM}— fastest${X}"
  echo "  2) Full stack       (dashboard + agent via Docker)    ${DIM}— recommended${X}"
  echo "  3) Full stack + HTTPS (Caddy reverse proxy, needs a domain)"
  echo "  4) Production        (build + connect to a Violet agent URL)"
  echo "  q) Quit"
  echo
  printf "Choice [2]: "; read -r choice || true
  case "${choice:-2}" in
    1) run_dev ;;
    2) run_docker ;;
    3) run_https ;;
    4) run_prod ;;
    q|Q) exit 0 ;;
    *) err "Unknown choice"; exit 1 ;;
  esac
}

case "${1:-menu}" in
  dev) run_dev ;;
  docker|stack|up) run_docker ;;
  https|tls) run_https ;;
  prod|production) run_prod ;;
  stop|down) stop_docker ;;
  logs) logs_docker ;;
  menu) menu ;;
  help|-h|--help) usage ;;
  *) err "Unknown command: $1"; echo; usage; exit 1 ;;
esac
