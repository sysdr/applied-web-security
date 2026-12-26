# Day 3: Global Error Handler

A SecureTask API that centralizes failures in one Express error handler.
Operational errors return a safe message and status. Programmer errors are
masked as `Internal Server Error` so stack traces, database messages and
secrets never reach the client. Outcomes are shown on a live dashboard.

## Run

```bash
./start.sh                 # install, build, test, start server + demo traffic
DEMO=0 ./start.sh          # real-time traffic only
PORT=3001 ./start.sh       # different port
./stop.sh                  # stop the server
```

Dashboard: http://localhost:3000/dashboard/

## Endpoints

| Method | Path           | Behaviour                                      |
| ------ | -------------- | ---------------------------------------------- |
| GET    | `/error`       | Operational 400 with the AppError message      |
| GET    | `/crash`       | Programmer error masked as 500                 |
| GET    | `/admin`       | Operational 403                                |
| GET    | `/api/db`      | Simulated outage, internals never returned     |
| GET    | `/api/health`  | Health check                                   |
| GET    | `/api/tasks`   | List tasks                                     |
| POST   | `/api/tasks`   | Create a task                                  |
| GET    | `/api/metrics` | Live metrics JSON (not counted as traffic)     |
| POST   | `/api/demo`    | Toggle demo traffic `{ "enabled": boolean }`   |
| GET    | `/dashboard/`  | Error-handling dashboard                       |
