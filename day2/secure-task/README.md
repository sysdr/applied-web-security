# Day 2: Implement Strict Zod Schemas

A secure task API where every request body and route parameter is parsed by a
strict Zod schema before it reaches a handler. Unknown fields (mass assignment),
wrong types, empty or oversized values, script injection and unknown enum
values are rejected with `400`, and the results are shown on a live dashboard.

## Run

```bash
./start.sh                 # install, build, test, start server + demo traffic
DEMO=0 ./start.sh          # real-time traffic only
PORT=3001 ./start.sh       # different port
./stop.sh                  # stop the server
```

Dashboard: http://localhost:3000/dashboard/

## Endpoints

| Method | Path             | Validation                                       |
| ------ | ---------------- | ------------------------------------------------ |
| POST   | `/api/tasks`     | `CreateTaskSchema` (strict body)                 |
| GET    | `/api/tasks/:id` | `TaskIdParamsSchema` (positive integer id)       |
| GET    | `/api/tasks`     | -                                                |
| GET    | `/api/metrics`   | -                                                |
| POST   | `/api/demo`      | `DemoToggleSchema` (`{ "enabled": boolean }`)    |
