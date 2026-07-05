import { v4 as uuid } from 'uuid';
import { query, withTransaction } from '../config/db';
import { AppError, notFound } from '../middleware/errorHandler';
import { isValidCron, nextCronFireTime } from '../utils/cron';
import { PageParams } from '../utils/pagination';

type JobType = 'IMMEDIATE' | 'DELAYED' | 'SCHEDULED' | 'RECURRING' | 'BATCH';

interface CreateJobInput {
  queueId: string;
  name: string;
  payload: Record<string, unknown>;
  type: JobType;
  priority?: number;
  maxAttempts?: number;
  idempotencyKey?: string;
  delaySeconds?: number;      // DELAYED
  scheduledAt?: string;       // SCHEDULED (ISO timestamp)
  cronExpression?: string;    // RECURRING
  timezone?: string;          // RECURRING
}

export async function createJob(input: CreateJobInput) {
  if (input.idempotencyKey) {
    const existing = await query(
      `SELECT * FROM jobs WHERE queue_id = $1 AND idempotency_key = $2`,
      [input.queueId, input.idempotencyKey],
    );
    if (existing.rowCount) return existing.rows[0]; // idempotent replay, not an error
  }

  let nextRunAt = new Date();
  let status: 'QUEUED' | 'SCHEDULED' = 'QUEUED';

  switch (input.type) {
    case 'IMMEDIATE':
      break; // now(), QUEUED
    case 'DELAYED': {
      const seconds = input.delaySeconds ?? 0;
      if (seconds <= 0) throw new AppError(422, 'VALIDATION_ERROR', 'delaySeconds must be > 0');
      nextRunAt = new Date(Date.now() + seconds * 1000);
      status = 'SCHEDULED';
      break;
    }
    case 'SCHEDULED': {
      if (!input.scheduledAt) throw new AppError(422, 'VALIDATION_ERROR', 'scheduledAt is required');
      nextRunAt = new Date(input.scheduledAt);
      if (Number.isNaN(nextRunAt.getTime()) || nextRunAt.getTime() <= Date.now()) {
        throw new AppError(422, 'VALIDATION_ERROR', 'scheduledAt must be a valid future timestamp');
      }
      status = 'SCHEDULED';
      break;
    }
    case 'RECURRING': {
      if (!input.cronExpression || !isValidCron(input.cronExpression)) {
        throw new AppError(422, 'VALIDATION_ERROR', 'cronExpression is missing or invalid');
      }
      nextRunAt = nextCronFireTime(input.cronExpression, new Date(), input.timezone ?? 'UTC');
      status = 'SCHEDULED';
      break;
    }
    case 'BATCH':
      break; // handled by createBatch, but a single BATCH-typed job behaves like IMMEDIATE
    default:
      throw new AppError(422, 'VALIDATION_ERROR', `Unknown job type: ${input.type}`);
  }

  const result = await query(
    `INSERT INTO jobs (queue_id, type, name, payload, status, priority, max_attempts,
                        cron_expression, timezone, idempotency_key, next_run_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING *`,
    [
      input.queueId,
      input.type,
      input.name,
      input.payload ?? {},
      status,
      input.priority ?? 0,
      input.maxAttempts ?? 5,
      input.type === 'RECURRING' ? input.cronExpression : null,
      input.timezone ?? 'UTC',
      input.idempotencyKey ?? null,
      nextRunAt,
    ],
  );

  const job = result.rows[0];

  if (input.type === 'SCHEDULED' || input.type === 'DELAYED' || input.type === 'RECURRING') {
    await query(`INSERT INTO scheduled_jobs (job_id, fire_at) VALUES ($1, $2)`, [job.id, nextRunAt]);
  }

  return job;
}

/** Creates many jobs that share a batch_id, so the dashboard can group and track them together. */
export async function createBatch(queueId: string, name: string, items: Record<string, unknown>[]) {
  const batchId = uuid();
  return withTransaction(async (client) => {
    const rows = [];
    for (const payload of items) {
      const result = await client.query(
        `INSERT INTO jobs (queue_id, type, name, payload, status, batch_id, next_run_at)
         VALUES ($1, 'BATCH', $2, $3, 'QUEUED', $4, now()) RETURNING *`,
        [queueId, name, payload, batchId],
      );
      rows.push(result.rows[0]);
    }
    return { batchId, jobs: rows };
  });
}

export async function listJobs(
  queueId: string,
  params: PageParams,
  filters: { status?: string; type?: string },
) {
  const conditions = ['queue_id = $1'];
  const values: unknown[] = [queueId];
  if (filters.status) {
    values.push(filters.status);
    conditions.push(`status = $${values.length}`);
  }
  if (filters.type) {
    values.push(filters.type);
    conditions.push(`type = $${values.length}`);
  }
  const where = conditions.join(' AND ');

  const [rows, count] = await Promise.all([
    query(
      `SELECT * FROM jobs WHERE ${where} ORDER BY created_at DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, params.pageSize, params.offset],
    ),
    query(`SELECT count(*) FROM jobs WHERE ${where}`, values),
  ]);
  return { rows: rows.rows, total: Number(count.rows[0].count) };
}

export async function getJob(jobId: string) {
  const job = await query(`SELECT * FROM jobs WHERE id = $1`, [jobId]);
  if (!job.rowCount) throw notFound('Job');

  const executions = await query(
    `SELECT id, worker_id, attempt_number, status, started_at, finished_at, duration_ms, error_message
     FROM job_executions WHERE job_id = $1 ORDER BY attempt_number DESC`,
    [jobId],
  );
  const logs = await query(
    `SELECT level, message, created_at FROM job_logs WHERE job_id = $1 ORDER BY created_at DESC LIMIT 200`,
    [jobId],
  );
  return { ...job.rows[0], executions: executions.rows, logs: logs.rows };
}

/** Manually re-queues a DEAD (or FAILED) job for another attempt, resetting its attempt counter. */
export async function retryJob(jobId: string) {
  const result = await query(
    `UPDATE jobs SET status = 'QUEUED', attempt_count = 0, next_run_at = now(), locked_until = NULL
     WHERE id = $1 AND status IN ('DEAD', 'FAILED') RETURNING *`,
    [jobId],
  );
  if (!result.rowCount) {
    throw new AppError(409, 'INVALID_STATE', 'Only DEAD or FAILED jobs can be retried');
  }
  return result.rows[0];
}

export async function cancelJob(jobId: string) {
  const result = await query(
    `UPDATE jobs SET status = 'COMPLETED', locked_until = NULL
     WHERE id = $1 AND status IN ('SCHEDULED', 'QUEUED') RETURNING *`,
    [jobId],
  );
  if (!result.rowCount) {
    throw new AppError(409, 'INVALID_STATE', 'Only SCHEDULED or QUEUED jobs can be cancelled');
  }
  return result.rows[0];
}
