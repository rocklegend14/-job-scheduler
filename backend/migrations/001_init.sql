-- =====================================================================
-- Distributed Job Scheduler — Initial Schema
--
-- Design notes (see docs/DESIGN_DECISIONS.md for the long version):
--   * UUIDs (v4) for every primary key. In a system with multiple
--     workers and eventual multi-node Postgres (or sharding) an
--     auto-increment int invites collisions and leaks row counts
--     through the API. UUIDs cost 16 bytes but remove that class of
--     problem entirely.
--   * Every table that is "owned" by a project cascades on delete.
--     Deleting a project should not leave orphaned queues/jobs behind.
--   * JOB EXECUTIONS is separate from JOBS. A job is the *definition*
--     ("run this payload, on this schedule, with this retry policy").
--     An execution is *one attempt* at running it. A recurring job has
--     one row in jobs and N rows in job_executions — this is what lets
--     us show retry history and per-attempt timing without mutating
--     the job row on every attempt.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto; -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext;   -- case-insensitive email column

CREATE TYPE job_status AS ENUM (
  'SCHEDULED',  -- created, waiting for its scheduled/delayed/cron time
  'QUEUED',     -- eligible to be claimed right now
  'CLAIMED',    -- a worker has claimed it, hasn't started executing yet
  'RUNNING',    -- actively executing
  'COMPLETED',  -- finished successfully
  'FAILED',     -- attempt failed, may still be retried
  'DEAD'        -- exhausted retries, moved to dead_letter_entries
);

CREATE TYPE job_type AS ENUM ('IMMEDIATE', 'DELAYED', 'SCHEDULED', 'RECURRING', 'BATCH');

CREATE TYPE retry_strategy AS ENUM ('FIXED', 'LINEAR', 'EXPONENTIAL');

CREATE TYPE execution_status AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED', 'TIMED_OUT');

CREATE TYPE worker_status AS ENUM ('ONLINE', 'IDLE', 'DRAINING', 'OFFLINE');

-- ---------------------------------------------------------------------
-- Organizations / Users / Projects
-- ---------------------------------------------------------------------

CREATE TABLE organizations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email          CITEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_users_org ON users(organization_id);

CREATE TABLE projects (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  api_key_hash    TEXT NOT NULL,        -- for worker/service-to-service auth
  created_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, name)
);
CREATE INDEX idx_projects_org ON projects(organization_id);

-- ---------------------------------------------------------------------
-- Retry policies are reusable — a project can define "aggressive-retry"
-- once and attach it to many queues instead of duplicating columns
-- on every queue row.
-- ---------------------------------------------------------------------

CREATE TABLE retry_policies (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  strategy        retry_strategy NOT NULL DEFAULT 'EXPONENTIAL',
  max_attempts    INT NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 0 AND 50),
  base_delay_ms   INT NOT NULL DEFAULT 1000 CHECK (base_delay_ms >= 0),
  max_delay_ms    INT NOT NULL DEFAULT 300000,
  jitter          BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (project_id, name)
);

-- ---------------------------------------------------------------------
-- Queues
-- ---------------------------------------------------------------------

CREATE TABLE queues (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id        UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  priority          INT NOT NULL DEFAULT 0,          -- higher = served first
  concurrency_limit INT NOT NULL DEFAULT 5 CHECK (concurrency_limit > 0),
  retry_policy_id   UUID REFERENCES retry_policies(id) ON DELETE SET NULL,
  is_paused         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, name)
);
CREATE INDEX idx_queues_project ON queues(project_id);

-- Running-total counters kept on the queue row so dashboard stats don't
-- require aggregating the whole jobs table on every page load. Updated
-- transactionally alongside job status transitions (see jobs.repository).
CREATE TABLE queue_stats (
  queue_id            UUID PRIMARY KEY REFERENCES queues(id) ON DELETE CASCADE,
  total_queued        BIGINT NOT NULL DEFAULT 0,
  total_running       BIGINT NOT NULL DEFAULT 0,
  total_completed     BIGINT NOT NULL DEFAULT 0,
  total_failed        BIGINT NOT NULL DEFAULT 0,
  total_dead          BIGINT NOT NULL DEFAULT 0,
  avg_duration_ms      DOUBLE PRECISION,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Jobs — the definition. next_run_at is the single field the scheduler
-- loop and the worker's claim query both filter on, regardless of
-- whether the job is immediate/delayed/scheduled/recurring.
-- ---------------------------------------------------------------------

CREATE TABLE jobs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id        UUID NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
  type            job_type NOT NULL DEFAULT 'IMMEDIATE',
  name            TEXT NOT NULL,
  payload         JSONB NOT NULL DEFAULT '{}',
  status          job_status NOT NULL DEFAULT 'SCHEDULED',
  priority        INT NOT NULL DEFAULT 0,
  cron_expression TEXT,                    -- set only for RECURRING
  timezone        TEXT DEFAULT 'UTC',
  batch_id        UUID,                    -- groups BATCH jobs submitted together
  idempotency_key TEXT,                    -- caller-supplied; prevents duplicate submission
  max_attempts    INT NOT NULL DEFAULT 5,
  attempt_count   INT NOT NULL DEFAULT 0,
  next_run_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_by      UUID,                    -- worker id, denormalized for quick lookup
  claimed_at      TIMESTAMPTZ,
  locked_until    TIMESTAMPTZ,             -- lease expiry; see worker/claim.ts
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_cron_only_recurring CHECK (
    (type = 'RECURRING' AND cron_expression IS NOT NULL) OR
    (type != 'RECURRING')
  )
);

-- The claim query is the hottest path in the whole system: workers poll
-- this constantly. A partial index on the eligible-to-claim subset keeps
-- it fast even with millions of completed/dead rows accumulated.
CREATE INDEX idx_jobs_claimable ON jobs (queue_id, priority DESC, next_run_at)
  WHERE status = 'QUEUED';
CREATE INDEX idx_jobs_queue_status ON jobs (queue_id, status);
CREATE INDEX idx_jobs_idempotency ON jobs (queue_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_jobs_batch ON jobs (batch_id) WHERE batch_id IS NOT NULL;
-- Reclaim jobs whose lease expired without the worker marking them done
-- (crash recovery) — see scheduler/reaper logic.
CREATE INDEX idx_jobs_stuck ON jobs (locked_until) WHERE status IN ('CLAIMED', 'RUNNING');

-- ---------------------------------------------------------------------
-- Scheduled jobs — kept separate from `jobs` so a single recurring
-- definition (jobs.type = RECURRING) can fan out into many concrete
-- upcoming firings without turning the jobs table's next_run_at into a
-- moving target that's hard to audit. The scheduler loop reads this
-- table and materializes rows into `jobs` (status QUEUED) as their
-- fire_at time arrives.
-- ---------------------------------------------------------------------

CREATE TABLE scheduled_jobs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id        UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  fire_at       TIMESTAMPTZ NOT NULL,
  materialized  BOOLEAN NOT NULL DEFAULT FALSE, -- true once copied into an executable job run
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_scheduled_jobs_due ON scheduled_jobs (fire_at) WHERE materialized = FALSE;

-- ---------------------------------------------------------------------
-- Workers & heartbeats (defined before job_executions, which has an FK
-- into workers for "who ran this attempt")
-- ---------------------------------------------------------------------

CREATE TABLE workers (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id     UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  hostname       TEXT NOT NULL,
  pid            INT,
  status         worker_status NOT NULL DEFAULT 'ONLINE',
  concurrency    INT NOT NULL DEFAULT 5,
  current_load   INT NOT NULL DEFAULT 0,
  queues         TEXT[] NOT NULL DEFAULT '{}',  -- queue names this worker polls; empty = all
  started_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_workers_project ON workers(project_id);

CREATE TABLE worker_heartbeats (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id   UUID NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cpu_pct     REAL,
  memory_mb   REAL,
  active_jobs INT NOT NULL DEFAULT 0
);
-- Heartbeats are high-volume and time-ordered; BRIN is much cheaper
-- than a B-tree for a column that's monotonically increasing.
CREATE INDEX idx_heartbeats_time ON worker_heartbeats USING BRIN (reported_at);
CREATE INDEX idx_heartbeats_worker ON worker_heartbeats(worker_id, reported_at DESC);

-- ---------------------------------------------------------------------
-- Job executions — one row per attempt.
-- ---------------------------------------------------------------------

CREATE TABLE job_executions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id         UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  worker_id      UUID REFERENCES workers(id) ON DELETE SET NULL,
  attempt_number INT NOT NULL,
  status         execution_status NOT NULL DEFAULT 'RUNNING',
  started_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at    TIMESTAMPTZ,
  duration_ms    INT,
  error_message  TEXT,
  error_stack    TEXT,
  result         JSONB
);
CREATE INDEX idx_executions_job ON job_executions(job_id, attempt_number);
CREATE INDEX idx_executions_worker ON job_executions(worker_id);

-- ---------------------------------------------------------------------
-- Job logs — structured, queryable execution logs (distinct from
-- application server logs). Partition-friendly by created_at if this
-- grows large; kept as a plain table with a BRIN index for now.
-- ---------------------------------------------------------------------

CREATE TABLE job_logs (
  id           BIGSERIAL PRIMARY KEY,
  job_id       UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  execution_id UUID REFERENCES job_executions(id) ON DELETE CASCADE,
  level        TEXT NOT NULL DEFAULT 'INFO' CHECK (level IN ('DEBUG','INFO','WARN','ERROR')),
  message      TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_job_logs_job ON job_logs(job_id, created_at);
CREATE INDEX idx_job_logs_time ON job_logs USING BRIN (created_at);

-- ---------------------------------------------------------------------
-- Dead letter queue — permanently failed jobs. Kept as its own table
-- (rather than just a job status) so DLQ entries can carry a snapshot
-- of the payload + failure reason independent of the mutable job row,
-- and so "replay from DLQ" is an explicit, auditable action.
-- ---------------------------------------------------------------------

CREATE TABLE dead_letter_entries (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id            UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  queue_id          UUID NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
  payload_snapshot  JSONB NOT NULL,
  final_error       TEXT,
  attempts_made     INT NOT NULL,
  moved_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  replayed_at       TIMESTAMPTZ,
  replayed_by       UUID REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX idx_dlq_queue ON dead_letter_entries(queue_id) WHERE replayed_at IS NULL;

-- ---------------------------------------------------------------------
-- updated_at trigger — applied to the tables that get mutated in place
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_jobs_updated_at BEFORE UPDATE ON jobs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
