#!/usr/bin/env bash

set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$ROOT_DIR/server"
CLIENT_DIR="$ROOT_DIR/client"
LIVEKIT_CONTAINER="${KESTREL_LIVEKIT_CONTAINER:-kestrel-livekit}"
LIVEKIT_IMAGE="${KESTREL_LIVEKIT_IMAGE:-livekit/livekit-server:latest}"
CLIENT_PORT="${KESTREL_CLIENT_PORT:-3000}"
API_PORT="${KESTREL_API_PORT:-8000}"
LOG_DIR="${TMPDIR:-/tmp}/kestrel-dev-logs"
LIVEKIT_CONFIG=""
STARTED_LIVEKIT=0
REUSE_CLIENT_PID=""
SERVICE_PIDS=()
SERVICE_NAMES=()
LOG_FILES=()

die() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

cleanup() {
  local code=$?
  trap - EXIT INT TERM
  for pid in "${SERVICE_PIDS[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
  for pid in "${SERVICE_PIDS[@]}"; do
    wait "$pid" 2>/dev/null || true
  done
  if [[ -n "${tail_pid:-}" ]]; then
    kill "$tail_pid" 2>/dev/null || true
    wait "$tail_pid" 2>/dev/null || true
  fi
  if (( STARTED_LIVEKIT )); then
    docker stop "$LIVEKIT_CONTAINER" >/dev/null 2>&1 || true
  fi
  if [[ -n "$LIVEKIT_CONFIG" ]]; then
    rm -f -- "$LIVEKIT_CONFIG"
  fi
  exit "$code"
}
trap cleanup EXIT INT TERM

port_in_use() {
  local port="$1"
  [[ -n "$(ss -ltnH "sport = :$port" 2>/dev/null || true)" ]]
}

port_pids() {
  local port="$1"
  ss -ltnpH "sport = :$port" 2>/dev/null | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u || true
}

wait_for_http() {
  local name="$1" url="$2"
  local attempt
  for attempt in $(seq 1 60); do
    if curl -sS -o /dev/null --max-time 2 "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
  done
  printf '%s did not respond at %s within 30 seconds.\n' "$name" "$url" >&2
  return 1
}

[[ -d "$CLIENT_DIR/node_modules" ]] || die "client dependencies are missing. Run (cd client && npm ci)."
[[ -x "$SERVER_DIR/.venv/bin/python" ]] || die "server/.venv is missing. Create the virtualenv and install server/requirements.txt."
[[ -f "$SERVER_DIR/.env" ]] || die "server/.env is missing. Copy server/.env.example and set local development values."
command -v docker >/dev/null || die "Docker is required to start LiveKit."
command -v curl >/dev/null || die "curl is required for startup readiness checks."
command -v ss >/dev/null || die "ss (iproute2) is required for port checks."
docker info >/dev/null 2>&1 || die "Docker is not running or this user cannot access its daemon."

# Validate required configuration without printing any secret values.
if ! env_problem="$("$SERVER_DIR/.venv/bin/python" - "$SERVER_DIR/.env" 2>&1 <<'PY'
import sys
from dotenv import dotenv_values
from cryptography.fernet import Fernet

env = dotenv_values(sys.argv[1])
required = (
    "DATABASE_URL",
    "DJANGO_SECRET_KEY",
    "OTP_PEPPER",
    "OUTBOX_FERNET_KEY",
    "INTEGRATION_FERNET_KEY",
    "LIVEKIT_URL",
    "LIVEKIT_PUBLIC_URL",
    "LIVEKIT_API_KEY",
    "LIVEKIT_API_SECRET",
    "APP_BASE_URL",
)
missing = [
    key for key in required
    if not (env.get(key) or "").strip() or (env.get(key) or "").strip().startswith("replace-")
]
if missing:
    raise SystemExit("Set these keys in server/.env: " + ", ".join(missing))
for key in ("OUTBOX_FERNET_KEY", "INTEGRATION_FERNET_KEY"):
    try:
        Fernet((env.get(key) or "").strip().encode())
    except Exception:
        raise SystemExit(f"{key} must be a valid Fernet key.") from None
if not (env.get("RESEND_API_KEY") or "").strip():
    print("Warning: RESEND_API_KEY is empty; queued email delivery will fail safely.", file=sys.stderr)
PY
)"; then
  die "Invalid server/.env configuration: $env_problem"
fi

EXPECTED_API_URL="http://127.0.0.1:$API_PORT"
export KESTREL_API_URL="${KESTREL_API_URL:-$EXPECTED_API_URL}"

# Never let the client silently move to another port or collide with another Next dev process.
if port_in_use "$CLIENT_PORT"; then
  while IFS= read -r pid; do
    [[ -n "$pid" && -d "/proc/$pid" ]] || continue
    cwd="$(readlink -f "/proc/$pid/cwd" 2>/dev/null || true)"
    if [[ "$cwd" == "$CLIENT_DIR" ]]; then
      REUSE_CLIENT_PID="$pid"
      break
    fi
  done < <(port_pids "$CLIENT_PORT")

  if [[ -n "$REUSE_CLIENT_PID" ]]; then
    running_api_url="$(tr '\0' '\n' < "/proc/$REUSE_CLIENT_PID/environ" 2>/dev/null | sed -n 's/^KESTREL_API_URL=//p' | head -n 1 || true)"
    if [[ "$running_api_url" != "$KESTREL_API_URL" ]]; then
      die "Port $CLIENT_PORT is served by a Kestrel client with KESTREL_API_URL='${running_api_url:-unset}', expected '$KESTREL_API_URL'. Stop that process and rerun."
    fi
    if ! curl -sS -o /dev/null --max-time 5 "http://127.0.0.1:$CLIENT_PORT/login" >/dev/null 2>&1; then
      die "Port $CLIENT_PORT is held by a Kestrel process (pid $REUSE_CLIENT_PID) that is not responding. Stop it and rerun."
    fi
    printf 'Reusing running Kestrel client on http://localhost:%s (pid %s)\n' "$CLIENT_PORT" "$REUSE_CLIENT_PID"
  else
    die "Port $CLIENT_PORT is already in use by another process. Stop it before running this script."
  fi
fi

if port_in_use "$API_PORT"; then
  die "Port $API_PORT is already in use. Stop the existing service before running this script."
fi

# Verify database reachability and migration state before starting background workers.
if ! (cd "$SERVER_DIR" && .venv/bin/python manage.py check --database default >/dev/null); then
  die "Django check failed. Fix the reported issue and rerun."
fi
if ! (cd "$SERVER_DIR" && .venv/bin/python manage.py migrate --check >/dev/null); then
  die "The database has unapplied migrations. Run (cd server && .venv/bin/python manage.py migrate), then rerun."
fi

mkdir -p "$LOG_DIR"

# LiveKit needs to use the same local credentials as Django. Generate a private,
# temporary config file so those values do not appear in process arguments/logs.
livekit_probe() {
  (cd "$SERVER_DIR" && .venv/bin/python - <<'PY'
import os
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
import django
django.setup()
from meetings import livekit
try:
    livekit.list_rooms()
except Exception as error:
    raise SystemExit(f"LiveKit preflight failed ({type(error).__name__}). Check LIVEKIT_URL and LIVEKIT_API_KEY/LIVEKIT_API_SECRET.")
PY
  )
}

container_state="$(docker inspect --format '{{.State.Status}}' "$LIVEKIT_CONTAINER" 2>/dev/null || true)"
if [[ "$container_state" == "running" ]]; then
  printf 'Reusing running LiveKit container: %s\n' "$LIVEKIT_CONTAINER"
elif [[ -n "$container_state" ]]; then
  docker start "$LIVEKIT_CONTAINER" >/dev/null || die "Could not start existing LiveKit container '$LIVEKIT_CONTAINER'."
  STARTED_LIVEKIT=1
  printf 'Started existing LiveKit container: %s\n' "$LIVEKIT_CONTAINER"
else
  port_owner="$(docker ps --filter publish=7880 --format '{{.Image}} {{.Names}}' | awk '$1 ~ /^livekit\/livekit-server([:@]|$)/ { print; exit }')"
  if [[ -n "$port_owner" ]]; then
    printf 'Reusing LiveKit already publishing port 7880: %s\n' "$port_owner"
  elif port_in_use 7880; then
    die "Port 7880 is already in use by a process that is not a LiveKit Docker container."
  else
    LIVEKIT_CONFIG="$(mktemp "${TMPDIR:-/tmp}/kestrel-livekit.XXXXXX.yaml")"
    chmod 600 "$LIVEKIT_CONFIG"
    "$SERVER_DIR/.venv/bin/python" - "$SERVER_DIR/.env" "$LIVEKIT_CONFIG" <<'PY'
import json
import sys
from pathlib import Path
from dotenv import dotenv_values

env = dotenv_values(sys.argv[1])
key = env.get("LIVEKIT_API_KEY")
secret = env.get("LIVEKIT_API_SECRET")
if not key or not secret or key.startswith("replace-") or secret.startswith("replace-"):
    raise SystemExit("Set LIVEKIT_API_KEY and LIVEKIT_API_SECRET in server/.env before starting LiveKit.")

config = (
    "port: 7880\n"
    "rtc:\n"
    "  tcp_port: 7881\n"
    "  port_range_start: 50000\n"
    "  port_range_end: 50020\n"
    "keys:\n"
    f"  {json.dumps(key)}: {json.dumps(secret)}\n"
)
Path(sys.argv[2]).write_text(config, encoding="utf-8")
PY
    docker run --detach --name "$LIVEKIT_CONTAINER" \
      --publish 7880:7880/tcp \
      --publish 7881:7881/tcp \
      --publish 7882:7882/udp \
      --publish 50000-50020:50000-50020/udp \
      --volume "$LIVEKIT_CONFIG:/etc/livekit.yaml:ro" \
      "$LIVEKIT_IMAGE" --config /etc/livekit.yaml >/dev/null \
      || die "Could not start LiveKit. Check whether its ports are already in use."
    STARTED_LIVEKIT=1
    rm -f -- "$LIVEKIT_CONFIG"
    LIVEKIT_CONFIG=""
    printf 'Started LiveKit container %s from %s\n' "$LIVEKIT_CONTAINER" "$LIVEKIT_IMAGE"
  fi
fi
livekit_probe || die "LiveKit is not reachable with the configured credentials. Check server/.env and the running LiveKit server."

start_service() {
  local name="$1"
  shift
  local logfile="$LOG_DIR/$name.log"
  printf 'Starting %-24s log: %s\n' "$name" "$logfile"
  "$@" >"$logfile" 2>&1 &
  SERVICE_PIDS+=("$!")
  SERVICE_NAMES+=("$name")
  LOG_FILES+=("$logfile")
}

start_service "django-api" bash -c 'cd "$1" && exec .venv/bin/python manage.py runserver "0.0.0.0:$2"' _ "$SERVER_DIR" "$API_PORT"
start_service "email-outbox-worker" bash -c 'cd "$1" && exec .venv/bin/python manage.py process_email_outbox' _ "$SERVER_DIR"
start_service "livekit-room-worker" bash -c 'cd "$1" && exec .venv/bin/python manage.py process_room_lifecycle' _ "$SERVER_DIR"
start_service "integration-probe-worker" bash -c 'cd "$1" && exec .venv/bin/python manage.py process_integration_probes --continuous' _ "$SERVER_DIR"
if [[ -z "$REUSE_CLIENT_PID" ]]; then
  start_service "next-client" bash -c 'cd "$1" && exec npm run dev -- --hostname 0.0.0.0 --port "$2"' _ "$CLIENT_DIR" "$CLIENT_PORT"
fi

wait_for_http "Django API" "$KESTREL_API_URL/api/auth/login" || die "Django API failed to start. Review $LOG_DIR/django-api.log."
wait_for_http "Next.js client" "http://127.0.0.1:$CLIENT_PORT/login" || die "Next.js client failed to start. Review $LOG_DIR/next-client.log."
for i in "${!SERVICE_PIDS[@]}"; do
  if ! kill -0 "${SERVICE_PIDS[$i]}" 2>/dev/null; then
    die "${SERVICE_NAMES[$i]} exited during startup. Review $LOG_DIR/${SERVICE_NAMES[$i]}.log."
  fi
done

printf '\nKestrel development services are ready:\n'
printf '  Client:  http://localhost:%s\n' "$CLIENT_PORT"
printf '  Django:  http://localhost:%s\n' "$API_PORT"
printf '  LiveKit: http://localhost:7880\n'
printf '  Logs:    %s\n' "$LOG_DIR"
printf 'PostgreSQL must already be running and match DATABASE_URL in server/.env.\n'
printf 'Press Ctrl+C to stop app processes and any LiveKit container started by this script.\n\n'

tail -n +1 -F "${LOG_FILES[@]}" &
tail_pid=$!

while :; do
  for i in "${!SERVICE_PIDS[@]}"; do
    if ! kill -0 "${SERVICE_PIDS[$i]}" 2>/dev/null; then
      printf '\n%s exited. Review %s/%s.log\n' "${SERVICE_NAMES[$i]}" "$LOG_DIR" "${SERVICE_NAMES[$i]}" >&2
      exit 1
    fi
  done
  sleep 1
done
