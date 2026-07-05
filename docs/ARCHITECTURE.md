# Architecture

## Components

```
                ┌───────────────┐
                │   Dashboard   │  (React)
                └───────┬───────┘
                        │ REST + WebSocket
                ┌───────▼───────┐
                │   API Server  │  (Express)
                │  + Scheduler  │  promotes due jobs, reaps stuck claims
                │      Loop     │
                └───────┬───────┘
                        │
                ┌───────▼───────┐
                │  PostgreSQL   │  single source of truth
                └───────▲───────┘
                        │ claims jobs, reports results
                ┌───────┴───────┐
                │  Worker(s)    │  (one or many processes)
                └───────────────┘
```

- **API server** — handles auth, project/queue/job CRUD, and serves the
  dashboard's data. Stateless; you can run more than one behind a load
  balancer.
- **Scheduler loop** — a `setInterval` inside the API process. Every second
  it: (1) promotes any `SCHEDULED` job whose fire time has arrived to
  `QUEUED`, and (2) reclaims jobs whose claim lease expired without the
  worker finishing (crash recovery).
- **Worker** — a separate process (`npm run worker`) that polls for `QUEUED`
  jobs, claims them, runs the matching handler function, and reports
  success/failure back to the database. You can run several worker
  processes at once; they don't coordinate directly with each other, only
  through the database.
- **PostgreSQL** — holds everything: jobs, queues, execution history, worker
  heartbeats, dead letter entries. There's no separate message broker —
  Postgres itself is the queue (see `docs/DESIGN_DECISIONS.md` for why).

## Why the API server and the worker are separate processes

The API needs to answer HTTP requests instantly. A worker executing a job
might block for seconds. Keeping them separate means a slow job never makes
the dashboard feel unresponsive, and you can scale the number of workers
independently of the number of API instances.

## Concurrency safety

Multiple workers can poll the same queue at the same time without ever
claiming the same job twice. This works because claiming a job is one SQL
transaction that uses `SELECT ... FOR UPDATE SKIP LOCKED`: if two workers
ask for a job at the same instant, Postgres gives the row to whichever
transaction asks first and the other one silently moves on to the next
candidate. No separate lock manager is needed. See the comment above
`claimJobs` in `backend/src/jobs/jobs.repository.ts` for the full
explanation.

## Data flow for one job

1. `POST /jobs` inserts a row with `status = QUEUED` (or `SCHEDULED` if it's
   delayed/scheduled/recurring).
2. The scheduler loop flips `SCHEDULED` → `QUEUED` when it's due.
3. A worker's poll loop claims it → `CLAIMED` → `RUNNING`.
4. The worker runs the handler and reports back:
   - success → `COMPLETED`
   - failure, attempts remaining → back to `QUEUED` with a delayed
     `next_run_at` (retry backoff)
   - failure, attempts exhausted → `DEAD` + a row in `dead_letter_entries`
