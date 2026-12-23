#!/usr/bin/env bash
# start.sh - installs, builds, tests and starts the Day 2 SecureTask API + dashboard.
# Env: PORT (default 3000), DEMO=1|0 (default 1), SKIP_TESTS=1 to skip tests.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

PORT="${PORT:-3000}"
DEMO="${DEMO:-1}"
PID_FILE="$PROJECT_DIR/app.pid"
LOG_FILE="$PROJECT_DIR/app.log"
ENTRY="$PROJECT_DIR/dist/index.js"
BASE_URL="http://localhost:$PORT"

fail() { echo "FAIL: $*" >&2; exit 1; }
port_in_use() { (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; }

echo "=== 1. Prerequisites ==="
for cmd in node npm curl; do
  command -v "$cmd" >/dev/null || fail "$cmd not found"
done
echo "node $(node -v), npm $(npm -v)"

echo "=== 2. Duplicate service check ==="
if [ -f "$PID_FILE" ]; then
  if kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
    fail "SecureTask already running (PID $(cat "$PID_FILE")). Run $PROJECT_DIR/stop.sh first."
  fi
  echo "Removing stale PID file"; rm -f "$PID_FILE"
fi
if pgrep -f "node $ENTRY" >/dev/null; then
  fail "Untracked SecureTask instance(s) running: $(pgrep -f "node $ENTRY" | tr '\n' ' '). Run $PROJECT_DIR/stop.sh first."
fi
port_in_use && fail "Port $PORT is already in use by another process (try PORT=3001 $PROJECT_DIR/start.sh)."
echo "No duplicate services, port $PORT is free"

echo "=== 3. Install and build ==="
if [ ! -d node_modules ] || [ package.json -nt node_modules/.package-lock.json ]; then
  npm install --no-audit --no-fund
else
  echo "Dependencies up to date"
fi
npm run build

echo "=== 4. Tests ==="
if [ "${SKIP_TESTS:-0}" = "1" ]; then
  echo "Skipped (SKIP_TESTS=1)"
else
  npm test || fail "Tests failed"
  echo "PASS: all tests"
fi

echo "=== 5. Start server ==="
PORT="$PORT" DEMO="$DEMO" nohup node "$ENTRY" >"$LOG_FILE" 2>&1 &
echo $! > "$PID_FILE"
for _ in $(seq 1 30); do
  curl -fs "$BASE_URL/api/health" >/dev/null && break
  kill -0 "$(cat "$PID_FILE")" 2>/dev/null || { cat "$LOG_FILE"; rm -f "$PID_FILE"; fail "Server exited during startup"; }
  sleep 0.5
done
curl -fs "$BASE_URL/api/health" >/dev/null || fail "Server did not become healthy (see $LOG_FILE)"
echo "Server PID $(cat "$PID_FILE"), log: $LOG_FILE"

echo "=== 6. Verify ==="
curl -fs -o /dev/null "$BASE_URL/dashboard/" || fail "Dashboard not reachable"
post() { curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -d "$1" "$BASE_URL/api/tasks"; }
[ "$(post '{"title":"Start script smoke test"}')" = 201 ] || fail "Valid task was not accepted"
[ "$(post '{"title":""}')" = 400 ] || fail "Empty title was not rejected"
[ "$(post '{"title":"Valid","isAdmin":true}')" = 400 ] || fail "Extra field was not rejected"
echo "Zod validation: valid=201, empty title=400, extra field=400"
sleep 3
curl -fs "$BASE_URL/api/metrics" | DEMO="$DEMO" node -e '
  let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
    const m = JSON.parse(s), v = m.validation;
    console.log(`totalRequests=${m.totalRequests} rps=${m.requestsPerSecond} avgLatencyMs=${m.avgLatencyMs} ` +
      `headerCoverage=${m.securityHeaderCoverage}% zodPassed=${v.passed} zodRejected=${v.rejected} ` +
      `passRate=${v.passRate}% tasks=${m.tasks} demo=${m.demo.enabled}`);
    const checks = { totalRequests: m.totalRequests, avgLatencyMs: m.avgLatencyMs, headerCoverage: m.securityHeaderCoverage,
      zodPassed: v.passed, zodRejected: v.rejected, tasks: m.tasks };
    if (process.env.DEMO === "1") Object.assign(checks, { requestsPerSecond: m.requestsPerSecond, demoSent: m.demo.sent });
    const zero = Object.entries(checks).filter(([, n]) => !(n > 0)).map(([k]) => k);
    if (zero.length) { console.error(`FAIL: metrics not updating: ${zero.join(", ")}`); process.exit(1); }
    console.log("PASS: dashboard metrics are updating");
  });' || fail "Metrics verification failed"

echo "=== Running ==="
echo "Dashboard: $BASE_URL/dashboard/"
echo "Stop with: $PROJECT_DIR/stop.sh"
