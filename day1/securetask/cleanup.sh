#!/usr/bin/env bash
# cleanup.sh - stops the app and Docker containers, prunes unused Docker resources,
# removes build/runtime artifacts and secret files so the project is safe to git push.
# Usage: ./cleanup.sh [--volumes]   (--volumes also prunes unused Docker volumes)
set -uo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"
PRUNE_VOLUMES=0
[ "${1:-}" = "--volumes" ] && PRUNE_VOLUMES=1

echo "=== 1. Stop application services ==="
if [ -x "$PROJECT_DIR/stop.sh" ]; then
  "$PROJECT_DIR/stop.sh"
else
  pkill -f "node $PROJECT_DIR/dist/index.js" && echo "Stopped SecureTask" || echo "SecureTask not running"
fi

echo "=== 2. Docker ==="
if ! command -v docker >/dev/null; then
  echo "Docker CLI not installed - skipped"
elif ! docker info >/dev/null 2>&1; then
  echo "Docker daemon not running - nothing to stop or prune"
else
  running="$(docker ps -q)"
  if [ -n "$running" ]; then
    echo "Stopping containers: $(echo "$running" | tr '\n' ' ')"
    docker stop $running >/dev/null
  else
    echo "No running containers"
  fi
  docker container prune -f
  docker image prune -af
  docker network prune -f
  docker builder prune -af
  [ "$PRUNE_VOLUMES" -eq 1 ] && docker volume prune -af
  docker system df
fi

echo "=== 3. Remove artifacts not meant for git ==="
for path in node_modules dist coverage .jest-cache .nyc_output .cache; do
  [ -e "$path" ] && rm -rf "$path" && echo "Removed: $path/"
done
find . -type f -not -path './node_modules/*' -not -path './.git/*' \
  \( -name '*.log' -o -name '*.pid' -o -name '*.tsbuildinfo' -o -name '.DS_Store' -o -name '*.swp' \) \
  -print -delete | sed 's/^/Removed: /'

echo "=== 4. Remove secrets / API keys ==="
find . -type f -not -path './node_modules/*' -not -path './.git/*' \( -name '.env' -o -name '.env.*' -o -name '*.pem' -o -name '*.key' -o -name '*.p12' -o -name 'id_rsa*' \) \
  ! -name '.env.example' -print -delete | sed 's/^/Removed secret file: /'
SECRET_PATTERN='(api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token|password)["'"'"' ]*[:=] *["'"'"'][^"'"'"']{8,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|-----BEGIN [A-Z ]*PRIVATE KEY'
if grep -rInE "$SECRET_PATTERN" . --exclude-dir=node_modules --exclude-dir=.git --exclude=package-lock.json --exclude=cleanup.sh; then
  echo "WARNING: possible hard-coded secrets above - remove them before pushing"
  exit 2
fi
echo "No API keys or secrets found"

echo "=== Done: project is clean ==="
du -sh "$PROJECT_DIR"
