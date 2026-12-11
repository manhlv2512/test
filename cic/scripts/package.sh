#!/usr/bin/env bash
# Build an offline release package for UAT/PROD hosts that have no internet.
#
#   ./scripts/package.sh                 # app only (server.js + node_modules + compose + scripts)
#   ./scripts/package.sh --with-image    # also bundle the Node 20 docker image (node-image.tar)
#
# Output: release/cic-gateway-<version>.tar.gz (+ .sha256)
#
# Env overrides:
#   NODE_IMAGE=node:20          image to export with --with-image
#   PLATFORM=linux/amd64        CPU architecture of the target VM (NOT your laptop's)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

WITH_IMAGE=0
for arg in "$@"; do
  case "$arg" in
    --with-image) WITH_IMAGE=1 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

NODE_IMAGE="${NODE_IMAGE:-node:20}"
PLATFORM="${PLATFORM:-linux/amd64}"
VERSION="$(node -p "require('./package.json').version")"
NAME="cic-gateway-${VERSION}"
STAGE="release/${NAME}"

echo "==> Typecheck, test, build"
npm run typecheck
npm test
npm run build

echo "==> Staging ${STAGE}"
rm -rf "${STAGE}" "release/${NAME}.tar.gz" "release/${NAME}.tar.gz.sha256"
mkdir -p "${STAGE}/dist"
cp dist/server.js "${STAGE}/dist/server.js"
cp package.json package-lock.json openapi.yaml README.md "${STAGE}/"
cp docker-compose.yml "${STAGE}/"
cp .env.template "${STAGE}/"
cp scripts/run.sh "${STAGE}/run.sh"
chmod 755 "${STAGE}/run.sh"

echo "==> Installing production dependencies (npm ci --omit=dev)"
( cd "${STAGE}" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error )

# Only pure-JS packages are portable from macOS to the RedHat VM.
NATIVE="$(find "${STAGE}/node_modules" \( -name '*.node' -o -name 'binding.gyp' \) -print | head -5)"
if [ -n "${NATIVE}" ]; then
  echo "ERROR: native addons found; they will not run on the target host:" >&2
  echo "${NATIVE}" >&2
  exit 1
fi

echo "==> Verifying the staged app starts with its own node_modules"
( cd "${STAGE}" && node -e "require('express');require('zod');require('helmet');require('express-rate-limit');console.log('node_modules OK')" )

if [ "${WITH_IMAGE}" = "1" ]; then
  echo "==> Exporting ${NODE_IMAGE} for ${PLATFORM}"
  docker pull --platform "${PLATFORM}" "${NODE_IMAGE}"
  ARCH="$(docker image inspect "${NODE_IMAGE}" --format '{{.Os}}/{{.Architecture}}')"
  if [ "${ARCH}" != "${PLATFORM}" ]; then
    echo "ERROR: local ${NODE_IMAGE} is ${ARCH}, expected ${PLATFORM}" >&2
    exit 1
  fi
  docker save "${NODE_IMAGE}" -o "${STAGE}/node-image.tar"
  echo "${NODE_IMAGE} ${ARCH} $(docker image inspect "${NODE_IMAGE}" --format '{{.Id}}')" > "${STAGE}/node-image.txt"
fi

echo "==> Creating archive"
chmod -R a+rX "${STAGE}"
# COPYFILE_DISABLE stops macOS tar from adding ._* AppleDouble files.
TAR_OWNER=(--owner=0 --group=0)
if tar --version 2>/dev/null | grep -qi bsdtar; then TAR_OWNER=(--uid 0 --gid 0 --uname root --gname root); fi
( cd release && COPYFILE_DISABLE=1 tar "${TAR_OWNER[@]}" -czf "${NAME}.tar.gz" "${NAME}" )
( cd release && shasum -a 256 "${NAME}.tar.gz" > "${NAME}.tar.gz.sha256" )

echo
echo "Done: release/${NAME}.tar.gz ($(du -h "release/${NAME}.tar.gz" | cut -f1))"
[ "${WITH_IMAGE}" = "1" ] || echo "Note: built without --with-image. The host must already have the Node 20 image loaded."
