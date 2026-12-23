#!/usr/bin/env bash
# stop.sh - stops every SecureTask server started from this project directory.
set -uo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="$PROJECT_DIR/app.pid"
ENTRY="$PROJECT_DIR/dist/index.js"

stop_pid() {
  local pid="$1"
  kill -0 "$pid" 2>/dev/null || return 0
  kill "$pid" 2>/dev/null
  for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || { echo "Stopped PID $pid"; return 0; }; sleep 0.25; done
  kill -9 "$pid" 2>/dev/null && echo "Force-killed PID $pid"
}

if [ -f "$PID_FILE" ]; then
  stop_pid "$(cat "$PID_FILE")"
  rm -f "$PID_FILE"
fi

for pid in $(pgrep -f "node $ENTRY" || true); do
  stop_pid "$pid"
done

echo "SecureTask stopped."
