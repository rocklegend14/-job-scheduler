# ER Diagram

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ USERS : has
    ORGANIZATIONS ||--o{ PROJECTS : has
    PROJECTS ||--o{ QUEUES : has
    PROJECTS ||--o{ WORKERS : has
    PROJECTS ||--o{ RETRY_POLICIES : defines
    QUEUES ||--o{ JOBS : contains
    QUEUES ||--|| QUEUE_STATS : tracks
    QUEUES }o--|| RETRY_POLICIES : uses
    JOBS ||--o{ JOB_EXECUTIONS : "attempts"
    JOBS ||--o{ SCHEDULED_JOBS : "future firings"
    JOBS ||--o{ JOB_LOGS : logs
    JOBS ||--o| DEAD_LETTER_ENTRIES : "if exhausted"
    WORKERS ||--o{ JOB_EXECUTIONS : runs
    WORKERS ||--o{ WORKER_HEARTBEATS : reports

    ORGANIZATIONS {
        uuid id
        text name
    }
    USERS {
        uuid id
        uuid organization_id
        text email
        text role
    }
    PROJECTS {
        uuid id
        uuid organization_id
        text name
        text api_key_hash
    }
    RETRY_POLICIES {
        uuid id
        text strategy
        int max_attempts
        int base_delay_ms
    }
    QUEUES {
        uuid id
        uuid project_id
        text name
        int priority
        int concurrency_limit
        bool is_paused
    }
    QUEUE_STATS {
        uuid queue_id
        bigint total_completed
        bigint total_failed
        bigint total_dead
    }
    JOBS {
        uuid id
        uuid queue_id
        text type
        text status
        jsonb payload
        int attempt_count
        int max_attempts
        timestamptz next_run_at
    }
    SCHEDULED_JOBS {
        uuid id
        uuid job_id
        timestamptz fire_at
    }
    JOB_EXECUTIONS {
        uuid id
        uuid job_id
        uuid worker_id
        int attempt_number
        text status
    }
    JOB_LOGS {
        bigint id
        uuid job_id
        text level
        text message
    }
    WORKERS {
        uuid id
        uuid project_id
        text hostname
        text status
    }
    WORKER_HEARTBEATS {
        uuid id
        uuid worker_id
        timestamptz reported_at
    }
    DEAD_LETTER_ENTRIES {
        uuid id
        uuid job_id
        text final_error
        int attempts_made
    }
```

Full column definitions, constraints, and indexes are in
`backend/migrations/001_init.sql`.

## Key design choices

- **`jobs` vs `job_executions`**: a job is the definition ("run this
  payload"); an execution is one attempt at it. This keeps retry history
  without overwriting anything.
- **`scheduled_jobs`**: separate table for future firings, so a recurring
  job's next run time doesn't need to be guessed from the job row.
- **`queue_stats`**: running counters updated alongside status changes, so
  the dashboard doesn't need to scan the whole `jobs` table for counts.
- **`dead_letter_entries`**: a permanent record, kept even after a job is
  replayed, separate from the mutable `jobs` row.
