#!/usr/bin/env bash
# Run on the UAT/PROD host (no internet needed).
#
#   tar xzf cic-gateway-<version>.tar.gz && cd cic-gateway-<version>
#   cp .env.template .env          # fill in real values, chmod 600
#   ./run.sh up                    # loads node-image.tar if present, then starts the container
#
# Usage: ./run.sh <up|down|restart|logs|status>
# Same command on every environment; the host's .env decides UAT vs PROD values.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

ACTION="${1:-}"
usage() { echo "Usage: ./run.sh <up|down|restart|logs|status>" >&2; exit 2; }
case "${ACTION}" in up|down|restart|logs|status) ;; *) usage ;; esac

ENV_FILE=".env"
COMPOSE_FILE="docker-compose.yml"
PROJECT="cic-gateway"

[ -f "${ENV_FILE}" ] || { echo "Missing .env. Run: cp .env.template .env, then fill in real values." >&2; exit 1; }
if grep -q "CHANGE_ME" "${ENV_FILE}"; then
  echo "${ENV_FILE} still contains CHANGE_ME placeholders:" >&2
  grep -n "CHANGE_ME" "${ENV_FILE}" | cut -d= -f1 >&2
  exit 1
fi
[ -f dist/server.js ] || { echo "Missing dist/server.js" >&2; exit 1; }
[ -d node_modules ] || { echo "Missing node_modules" >&2; exit 1; }

# docker compose v2 plugin, or standalone docker-compose v1 (>= 1.27)
if docker compose version >/dev/null 2>&1; then
  DC=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  DC=(docker-compose)
else
  echo "Neither 'docker compose' nor 'docker-compose' is installed." >&2; exit 1
fi
DC+=(-p "${PROJECT}" --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}")

if [ "${ACTION}" = "up" ] || [ "${ACTION}" = "restart" ]; then
  IMAGE="$(grep -E '^NODE_IMAGE=' "${ENV_FILE}" | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
  IMAGE="${IMAGE:-node:20}"
  if ! docker image inspect "${IMAGE}" >/dev/null 2>&1; then
    if [ -f node-image.tar ]; then
      echo "==> Loading ${IMAGE} from node-image.tar"
      docker load -i node-image.tar
    else
      echo "Image ${IMAGE} is not loaded and node-image.tar is not in this package." >&2
      echo "Load it first: docker load -i <node-image.tar>" >&2
      exit 1
    fi
  fi
fi

case "${ACTION}" in
  up)      "${DC[@]}" up -d ;;
  down)    "${DC[@]}" down ;;
  restart) "${DC[@]}" up -d --force-recreate ;;
  logs)    "${DC[@]}" logs -f --tail=200 ;;
  status)  "${DC[@]}" ps ;;
esac
