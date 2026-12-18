#!/usr/bin/env bash
# Build and push Lumen LDAP Console multi-arch images (linux/amd64 + linux/arm64)
# to Tencent Cloud Container Registry (CCR), with explicit arch tags plus a
# combined manifest tag.
#
# Usage:
#   ./scripts/build-image.sh                 # sync build context, build, push, verify
#   ./scripts/build-image.sh --skip-sync     # reuse previously synced context
#   CCR_NAMESPACE=muzhou VERSION=1.2.4 ./scripts/build-image.sh
#
# Requirements:
#   - A Docker build host with buildx and a multi-platform builder (default: multiarch)
#   - REMOTE_HOST / REMOTE_USER / REMOTE_KEY pointing at that host (must be logged in to CCR)
#   - SSH key (default ~/.ssh/id_ed25519, override with REMOTE_KEY)
#
# Defaults produce:
#   ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console:1.2.4-amd64   (linux/amd64)
#   ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console:1.2.4-arm64   (linux/arm64/v8)
#   ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console:1.2.4         (multi-arch manifest)
#   ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console:latest        (multi-arch manifest)
#
# Note: the base image mirror default works from the build host; override
# NODE_IMAGE=node:24-bookworm-slim if your builder reaches Docker Hub directly.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REMOTE_HOST="${REMOTE_HOST:?Set REMOTE_HOST to a Docker build host with buildx}"
REMOTE_USER="${REMOTE_USER:-root}"
REMOTE_KEY="${REMOTE_KEY:-$HOME/.ssh/id_ed25519}"
REMOTE_BUILD_DIR="${REMOTE_BUILD_DIR:-/tmp/lumen-image-build}"
SSH_OPTS=(-i "$REMOTE_KEY" -o StrictHostKeyChecking=no -o ConnectTimeout=10)
RSYNC_RSH="ssh ${SSH_OPTS[*]}"

REGISTRY="${REGISTRY:-ccr.ccs.tencentyun.com}"
CCR_NAMESPACE="${CCR_NAMESPACE:-muzhou}"
IMAGE_NAME="${IMAGE_NAME:-lumen-ldap-console}"
VERSION="${VERSION:-1.2.4}"
REPO="${REGISTRY}/${CCR_NAMESPACE}/${IMAGE_NAME}"
NODE_IMAGE="${NODE_IMAGE:-docker.m.daocloud.io/library/node:24-bookworm-slim}"
BUILDER="${BUILDER:-multiarch}"
PLATFORMS=(amd64 arm64)

DO_SYNC=1
for arg in "$@"; do
  case "$arg" in
    --skip-sync) DO_SYNC=0 ;;
    -h|--help) sed -n '2,28p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

log() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }

if [[ "$DO_SYNC" == "1" ]]; then
  log "Syncing Docker build context to ${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_BUILD_DIR}…"
  ssh "${SSH_OPTS[@]}" "${REMOTE_USER}@${REMOTE_HOST}" "mkdir -p '${REMOTE_BUILD_DIR}'"
  rsync -az --delete -e "$RSYNC_RSH" \
    "$ROOT_DIR/Dockerfile" "$ROOT_DIR/.dockerignore" \
    "${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_BUILD_DIR}/"
  rsync -az --delete -e "$RSYNC_RSH" \
    --exclude node_modules --exclude dist --exclude data --exclude .env --exclude '*.tsbuildinfo' \
    "$ROOT_DIR/server/" "${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_BUILD_DIR}/server/"
  rsync -az --delete -e "$RSYNC_RSH" \
    --exclude node_modules --exclude dist --exclude '*.tsbuildinfo' \
    "$ROOT_DIR/web/" "${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_BUILD_DIR}/web/"
  ssh "${SSH_OPTS[@]}" "${REMOTE_USER}@${REMOTE_HOST}" "chmod -R a+rX '${REMOTE_BUILD_DIR}'"
fi

log "Building + pushing ${REPO} (${PLATFORMS[*]}) with builder '${BUILDER}'…"
ssh "${SSH_OPTS[@]}" "${REMOTE_USER}@${REMOTE_HOST}" "set -euo pipefail
  cd '${REMOTE_BUILD_DIR}'
  for arch in ${PLATFORMS[*]}; do
    echo \"--- build linux/\${arch} -> ${REPO}:${VERSION}-\${arch}\"
    docker buildx build --builder '${BUILDER}' \
      --build-arg NODE_IMAGE='${NODE_IMAGE}' \
      --build-arg APP_VERSION='${VERSION}' \
      --platform \"linux/\${arch}\" \
      -f Dockerfile \
      -t '${REPO}:${VERSION}-'\"\${arch}\" \
      --push .
  done
  echo '--- create multi-arch manifests'
  docker buildx imagetools create \
    -t '${REPO}:${VERSION}' \
    -t '${REPO}:latest' \
    '${REPO}:${VERSION}-amd64' \
    '${REPO}:${VERSION}-arm64'
  echo '--- verify manifests'
  docker buildx imagetools inspect '${REPO}:${VERSION}'
  docker buildx imagetools inspect '${REPO}:latest'
"

log "Done."
echo "  amd64 : ${REPO}:${VERSION}-amd64"
echo "  arm64 : ${REPO}:${VERSION}-arm64"
echo "  multi : ${REPO}:${VERSION}  /  ${REPO}:latest"
