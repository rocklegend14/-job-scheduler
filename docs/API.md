# API Reference

Base URL: `/api`. All routes except `/auth/*` require `Authorization: Bearer <token>`.

## Auth

| Method | Path | Description |
|---|---|---|
| POST | `/auth/register` | Create an organization + owner account |
| POST | `/auth/login` | Get a JWT |

## Projects

| Method | Path | Description |
|---|---|---|
| GET | `/projects` | List projects in your organization |
| POST | `/projects` | Create a project (returns a one-time API key) |
| GET | `/projects/:id` | Get one project |

## Queues

| Method | Path | Description |
|---|---|---|
| GET | `/projects/:projectId/queues` | List queues |
| POST | `/projects/:projectId/queues` | Create a queue (name, priority, concurrency, retry policy) |
| GET | `/projects/:projectId/queues/:queueId` | Get one queue + live stats |
| PATCH | `/projects/:projectId/queues/:queueId` | Update priority / concurrency limit |
| POST | `/projects/:projectId/queues/:queueId/pause` | Pause (stop claiming new jobs) |
| POST | `/projects/:projectId/queues/:queueId/resume` | Resume |

## Jobs

| Method | Path | Description |
|---|---|---|
| GET | `/projects/:projectId/queues/:queueId/jobs` | List jobs (filter by `status`, `type`; paginated) |
| POST | `/projects/:projectId/queues/:queueId/jobs` | Submit a job |
| POST | `/projects/:projectId/queues/:queueId/jobs/batch` | Submit many jobs at once |
| GET | `/projects/:projectId/queues/:queueId/jobs/:jobId` | Get a job with its execution history and logs |
| POST | `/projects/:projectId/queues/:queueId/jobs/:jobId/retry` | Retry a `DEAD`/`FAILED` job |
| POST | `/projects/:projectId/queues/:queueId/jobs/:jobId/cancel` | Cancel a `SCHEDULED`/`QUEUED` job |

### Submitting a job

```json
POST /projects/:projectId/queues/:queueId/jobs
{
  "name": "send-email",
  "type": "IMMEDIATE",
  "payload": { "to": "user@example.com" }
}
```

`type` is one of `IMMEDIATE`, `DELAYED`, `SCHEDULED`, `RECURRING`, `BATCH`.
Depending on type, also send:

- `DELAYED` → `delaySeconds`
- `SCHEDULED` → `scheduledAt` (ISO timestamp)
- `RECURRING` → `cronExpression` (and optional `timezone`)

## Dead letter queue

| Method | Path | Description |
|---|---|---|
| GET | `/projects/:projectId/queues/:queueId/dlq` | List permanently failed jobs |
| POST | `/projects/:projectId/queues/:queueId/dlq/:entryId/replay` | Re-queue it |

## Metrics

| Method | Path | Description |
|---|---|---|
| GET | `/metrics/projects/:projectId/overview` | Queue/job/worker counts for the dashboard header |
| GET | `/metrics/projects/:projectId/throughput?minutes=60` | Completed/failed per minute |
| GET | `/metrics/projects/:projectId/workers` | Worker list with last heartbeat |

## Error format

```json
{ "error": { "code": "NOT_FOUND", "message": "Job not found" } }
```

## Pagination

List endpoints accept `?page=1&pageSize=20` and respond with:

```json
{ "data": [...], "pagination": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 } }
```
