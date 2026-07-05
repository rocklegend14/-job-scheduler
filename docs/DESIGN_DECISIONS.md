# Design Decisions

A few of the choices that aren't obvious from just reading the code.

**Postgres as the queue, no separate broker (Redis/RabbitMQ/Kafka).**
`SELECT ... FOR UPDATE SKIP LOCKED` gives safe concurrent job claiming
without another moving part to run and monitor. The trade-off is throughput
ceiling — a dedicated broker would scale further — but for the scale this
system targets, one less service to operate is worth more than the extra
headroom.

**A job definition and a job execution are different rows.**
`jobs` is "what to run"; `job_executions` is "one attempt at running it".
This means retry history is just more rows, not something bolted onto the
job with counters that get overwritten.

**Claims use a lease (`locked_until`), not a permanent flag.**
If a worker crashes mid-job, nothing marks it done. A background reaper
puts any job whose lease expired back into `QUEUED`. The cost of this is
that job handlers must be idempotent — the same job could run twice if a
worker dies right after finishing but before reporting success. That's the
standard trade-off for "at-least-once" execution, and it's the one this
system makes.

**Retry backoff uses full jitter.**
Delay = `random(0, computed_delay)` rather than a fixed exponential curve.
Without jitter, many jobs that fail at the same moment (e.g. a downstream
API outage) would all retry at the same moment again, repeating the
overload. This is the approach AWS's architecture blog recommends for the
same reason.

**Recurring (cron) jobs get a new row per firing.**
Rather than reusing one job row and resetting it every time the cron fires,
each firing is its own row in `jobs`. This keeps execution history per
firing instead of overwriting it, at the cost of the `jobs` table growing
faster for heavily recurring workloads (acceptable — it's indexed for this).

**Dead letter entries are kept even after replay.**
`replayed_at` is set rather than deleting the row, so there's a permanent
audit trail of what failed and when it was retried.

**Frontend polls REST by default; WebSocket is a bonus layer, not a
requirement.**
Every page works with plain polling (2–5 second intervals) against the same
endpoints. A WebSocket hub also broadcasts job state changes for slightly
snappier updates, but nothing breaks if a client doesn't use it — that
felt safer than requiring a persistent connection for the dashboard to
function at all.

## Known limitations

- No rate limiting on the API yet.
- Role-based permissions exist (`middleware/auth.ts` has `requireRole`) but
  aren't enforced on every route — currently any authenticated user in an
  organization can manage its projects.
- The migration has been reviewed carefully but not run against a live
  Postgres server in this environment (no internet access to install
  Postgres in the sandbox this was built in). Run `npm run migrate` first
  thing in a real environment and confirm it applies cleanly.
