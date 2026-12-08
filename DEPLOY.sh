#!/usr/bin/env bash
# Redeploy Leebrus: build a new image, stop the running app, start the new one.
#
#   ./DEPLOY.sh            build → stop old app → start new → wait until healthy
#   ./DEPLOY.sh --no-cache build without the Docker layer cache
#   ./DEPLOY.sh --all      also restart PostgreSQL (data stays in the volume)
#
# The new image is built BEFORE the old container is stopped: if the build fails,
# the current version keeps running, and downtime is only the restart itself.
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_DIR="$ROOT/back"
ENV_FILE="$COMPOSE_DIR/.env"
APP_SERVICE="app"
APP_CONTAINER="multitool_app"
HEALTH_TIMEOUT=90

NO_CACHE=""
RESTART_ALL=0
for arg in "$@"; do
  case "$arg" in
    --no-cache) NO_CACHE="--no-cache" ;;
    --all) RESTART_ALL=1 ;;
    -h | --help)
      sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (see --help)" >&2
      exit 2
      ;;
  esac
done

step() { printf '\n\033[1;34m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
ok() { printf '\033[32m✓\033[0m %s\n' "$*"; }
fail() {
  printf '\033[31m✗ %s\033[0m\n' "$*" >&2
  exit 1
}

trap 'fail "Deploy aborted at line $LINENO."' ERR

# ---------------------------------------------------------------- preflight
step "Preflight checks"

command -v docker >/dev/null || fail "docker is not installed."
if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null; then
  COMPOSE=(docker-compose)
else
  fail "Docker Compose is not installed."
fi
docker info >/dev/null 2>&1 || fail "Cannot talk to the Docker daemon (is it running? is this user in the docker group?)."

[[ -f "$ENV_FILE" ]] || fail "Missing $ENV_FILE — copy back/.env.example and fill it in."

env_value() { grep -E "^$1=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- || true; }
pepper="$(env_value SESSION_PEPPER)"
((${#pepper} >= 32)) || fail "SESSION_PEPPER in back/.env must be at least 32 characters."
[[ -n "$(env_value POSTGRES_PASSWORD)" ]] || fail "POSTGRES_PASSWORD must be set in back/.env."

# Proxies moved from LIBRUS_PROXIES in back/.env to proxies/*.txt: move them once (values are never printed).
PROXY_DIR="$ROOT/proxies"
mkdir -p "$PROXY_DIR"
legacy="$(env_value LIBRUS_PROXIES)"
if [[ -n "$legacy" ]]; then
  if [[ -s "$PROXY_DIR/socks5.txt" ]]; then
    echo "  note: proxies/socks5.txt already exists — LIBRUS_PROXIES in back/.env is ignored, delete that line."
  else
    tr -d "\"'" <<<"$legacy" | tr ', ' '\n\n' | sed '/^$/d' >"$PROXY_DIR/socks5.txt"
    cp -p "$ENV_FILE" "$ENV_FILE.bak"
    sed -i '/^LIBRUS_PROXIES=/d; /^# Comma separated socks5/d' "$ENV_FILE"
    ok "Moved $(wc -l <"$PROXY_DIR/socks5.txt") proxies from back/.env to proxies/socks5.txt (old .env: back/.env.bak)"
  fi
fi
proxy_count="$(cat "$PROXY_DIR"/socks5.txt "$PROXY_DIR"/http.txt "$PROXY_DIR"/https.txt 2>/dev/null | sed 's/#.*//' | grep -c '[^[:space:]]' || true)"
if ((proxy_count > 0)); then
  ok "Proxies: $proxy_count in proxies/ (socks5.txt, http.txt, https.txt)"
else
  echo "  note: no proxies in proxies/socks5.txt, http.txt or https.txt — Librus will be called directly."
fi
ok "Docker, Compose and back/.env look fine"

cd "$COMPOSE_DIR"
compose() { "${COMPOSE[@]}" "$@"; }

# ---------------------------------------------------------------- build
step "Building the new image${NO_CACHE:+ (no cache)}"
compose build --pull $NO_CACHE "$APP_SERVICE"
ok "Image built"

# ---------------------------------------------------------------- stop
if ((RESTART_ALL)); then
  step "Stopping all services (app + database)"
  compose down --remove-orphans
else
  step "Stopping the running app"
  compose stop "$APP_SERVICE" || true
  compose rm -f "$APP_SERVICE" || true
fi
ok "Stopped"

# ---------------------------------------------------------------- start
step "Starting"
compose up -d --remove-orphans
ok "Containers started"

step "Waiting for the app to become healthy (up to ${HEALTH_TIMEOUT}s)"
deadline=$((SECONDS + HEALTH_TIMEOUT))
status="starting"
while ((SECONDS < deadline)); do
  status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$APP_CONTAINER" 2>/dev/null || echo missing)"
  case "$status" in
    healthy) break ;;
    unhealthy | exited | dead | missing) break ;;
  esac
  sleep 3
done

if [[ "$status" != "healthy" ]]; then
  echo
  compose ps
  echo
  echo "Last log lines of $APP_CONTAINER:"
  docker logs --tail 40 "$APP_CONTAINER" 2>&1 || true
  echo
  echo "Hint: the app must listen on 3000 inside the container — look for \"port\":3000 in the log above."
  trap - ERR
  fail "App is '$status' after deploy."
fi
ok "App is healthy"

# ---------------------------------------------------------------- cleanup
docker image prune -f >/dev/null 2>&1 || true

port="$(env_value APP_PORT)"
[[ -n "$port" ]] || port="$(env_value PORT)"
step "Done"
compose ps
echo
ok "Leebrus is running: http://localhost:${port:-3000}"
