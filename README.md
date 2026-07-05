# Distributed Job Scheduler

A backend system for submitting, scheduling, and running background jobs across
multiple queues and workers, with retries, a dead letter queue, and a web
dashboard to monitor everything.

## Stack

- **Backend / Worker:** Node.js, TypeScript, Express, PostgreSQL (`pg`)
- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Tests:** Vitest

The assignment brief didn't specify a stack, so this one was chosen because
it's widely used for exactly this kind of system and keeps the whole project
in one language.

## Project structure

```
backend/    API server, scheduler loop, worker process, DB migrations
frontend/   React dashboard
docs/       Architecture, ER diagram, API reference, design notes
```

## Running it locally

You need Node.js 18+ and a PostgreSQL database.

### 1. Backend

```bash
cd backend
cp .env.example .env      # edit DATABASE_URL if needed
npm install
npm run migrate           # creates all tables
npm run dev                # starts the API server on port 4000
```

In a second terminal, start a worker (it actually executes jobs):

```bash
cd backend
npm run worker
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev                # starts on port 5173, proxies /api to :4000
```

Open `http://localhost:5173`, register an account, create a project, then
create a queue and submit a job.

### 3. Tests

```bash
cd backend
npm test
```

## How a job moves through the system

1. You submit a job to a queue (immediately, after a delay, at a scheduled
   time, or on a cron schedule).
2. The scheduler loop promotes it to `QUEUED` once it's due to run.
3. A worker claims it (`CLAIMED`), runs it (`RUNNING`), and reports the
   result.
4. On success it becomes `COMPLETED`. On failure it's retried with backoff
   until `max_attempts` is reached, then it moves to the dead letter queue
   (`DEAD`) where it can be inspected and replayed from the dashboard.

See `docs/ARCHITECTURE.md` and `docs/DESIGN_DECISIONS.md` for why it's built
this way, and `docs/API.md` for the full endpoint list.
