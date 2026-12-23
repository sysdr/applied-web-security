# SecureTask API - Day 1
Foundation for the SecureTask API: security headers via Helmet, input validation,
and a live security dashboard fed by real-time request metrics.

## Prerequisites
- Node.js 22+, npm, curl

## Usage (run from anywhere, paths are resolved from the script location)
- `./start.sh` - install, build, test, start the server (demo traffic on by default)
- `./stop.sh` - stop all servers started from this directory
- `./cleanup.sh` - stop app + Docker containers, prune unused Docker resources, remove
  node_modules/dist/logs and secret files before a git push (`--volumes` also prunes volumes)
- `npm test` - run the test suite
- `DEMO=0 ./start.sh` - start without the built-in demo traffic generator
- `PORT=4000 ./start.sh` - use another port

## Endpoints
- `GET /` - API banner
- `GET /api/health` - health check
- `GET|POST /api/tasks` - tasks (titles are validated, max body 10kb)
- `GET /api/metrics` - live metrics JSON (not counted as traffic)
- `POST /api/demo` `{"enabled": true|false}` - toggle demo traffic
- `GET /dashboard/` - security dashboard (refreshes every second)
