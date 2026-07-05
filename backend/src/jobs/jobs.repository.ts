import { PoolClient } from 'pg';
import { query, withTransaction } from '../config/db';
import { computeBackoffMs, isExhausted } from '../utils/retry';
import { broadcast } from '../websocket/ws';

export interface ClaimedJob {
  id: string;
  queue_id: string;
  name: string;
  payload: unknown;
  attempt_count: number;
  max_attempts: number;
}

/**
 * Atomically claims up to `limit` runnable jobs for a worker.
 *
 * Why this is safe under concurrency:
 *  - `FOR UPDATE SKIP LOCKED` means two workers racing this query never
 *    receive the same row: whichever transaction gets the row lock first
 *    wins, and the second just skips it and moves to the next candidate
 *    instead of blocking. No advisory locks, no external coordinator.
 *  - The SELECT and the UPDATE happen in the same transaction, so there
 *    is no window between "I decided to claim this job" and "I marked it
 *    claimed" where another worker could grab it too.
 *  - `locked_until` is a lease, not a permanent flag. If a worker crashes
 *    mid-execution, the reaper (scheduler/reaper.ts) finds jobs whose
 *    lease expired without a completion and puts them back in the queue
 *    — that's what makes the claim recoverable instead of a permanent
 *    black hole.
 *  - Respecting `concurrency_limit` per queue is done by subtracting the
 *    count of jobs currently CLAIMED/RUNNING in that queue from the
 *    limit, inside the same query — so a queue configured for
 *    concurrency 5 never has a 6th job claimed even if ten workers ask
 *    at the exact same millisecond.
 */
export async function claimJobs(
  workerId: string,
  queueNames: string[] | null, // null = any queue this project owns
  limit: number,
  leaseMs: number,
): Promise<ClaimedJob[]> {
  return withTransaction(async (client) => {
    const queueFilter = queueNames && queueNames.length ? 'AND q.name = ANY($3)' : '';
    const params: unknown[] = [limit, leaseMs];
    if (queueFilter) params.push(queueNames);

    const candidates = await client.query(
      `
      WITH eligible_queues AS (
        SELECT q.id, q.concurrency_limit,
               (SELECT count(*) FROM jobs j2
                WHERE j2.queue_id = q.id AND j2.status IN ('CLAIMED', 'RUNNING')) AS in_flight
        FROM queues q
        WHERE q.is_paused = FALSE ${queueFilter}
      )
      SELECT j.id, j.queue_id, j.name, j.payload, j.attempt_count, j.max_attempts
      FROM jobs j
      JOIN eligible_queues eq ON eq.id = j.queue_id
      WHERE j.status = 'QUEUED'
        AND j.next_run_at <= now()
        AND eq.in_flight < eq.concurrency_limit
      ORDER BY j.priority DESC, j.next_run_at ASC
      LIMIT $1
      FOR UPDATE OF j SKIP LOCKED
      `,
      params,
    );

    if (candidates.rowCount === 0) return [];

    const ids = candidates.rows.map((r) => r.id);
    await client.query(
      `UPDATE jobs
       SET status = 'CLAIMED', claimed_by = $2, claimed_at = now(),
           locked_until = now() + ($3 || ' milliseconds')::interval
       WHERE id = ANY($1)`,
      [ids, workerId, leaseMs],
    );

    return candidates.rows as ClaimedJob[];
  });
}

/** Marks a claimed job as actively running and inserts the execution row. */
export async function startExecution(jobId: string, workerId: string, attemptNumber: number) {
  return withTransaction(async (client) => {
    await client.query(`UPDATE jobs SET status = 'RUNNING' WHERE id = $1`, [jobId]);
    const exec = await client.query(
      `INSERT INTO job_executions (job_id, worker_id, attempt_number, status)
       VALUES ($1, $2, $3, 'RUNNING') RETURNING id`,
      [jobId, workerId, attemptNumber],
    );
    return exec.rows[0].id as string;
  });
}

export async function completeExecution(
  executionId: string,
  jobId: string,
  durationMs: number,
  result: unknown,
) {
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE job_executions SET status = 'SUCCEEDED', finished_at = now(), duration_ms = $2, result = $3
       WHERE id = $1`,
      [executionId, durationMs, result ?? null],
    );
    await client.query(
      `UPDATE jobs SET status = 'COMPLETED', attempt_count = attempt_count + 1, locked_until = NULL WHERE id = $1`,
      [jobId],
    );
    await bumpQueueStats(client, jobId, 'total_completed', durationMs);
  });
  broadcast('job.completed', { jobId, durationMs });
}

interface RetryPolicyRow {
  strategy: 'FIXED' | 'LINEAR' | 'EXPONENTIAL';
  base_delay_ms: number;
  max_delay_ms: number;
  jitter: boolean;
}

/**
 * Handles a failed attempt: records the failure, then either schedules a
 * retry (status back to QUEUED with a future next_run_at) or moves the
 * job to the dead letter queue if attempts are exhausted.
 */
export async function failExecution(
  executionId: string,
  jobId: string,
  durationMs: number,
  error: Error,
) {
  return withTransaction(async (client) => {
    await client.query(
      `UPDATE job_executions SET status = 'FAILED', finished_at = now(), duration_ms = $2,
              error_message = $3, error_stack = $4
       WHERE id = $1`,
      [executionId, durationMs, error.message, error.stack ?? null],
    );

    const jobRow = await client.query(
      `SELECT j.id, j.queue_id, j.payload, j.attempt_count + 1 AS new_attempt_count, j.max_attempts,
              rp.strategy, rp.base_delay_ms, rp.max_delay_ms, rp.jitter
       FROM jobs j
       LEFT JOIN queues q ON q.id = j.queue_id
       LEFT JOIN retry_policies rp ON rp.id = q.retry_policy_id
       WHERE j.id = $1 FOR UPDATE`,
      [jobId],
    );
    const job = jobRow.rows[0];
    const attemptCount = job.new_attempt_count;

    if (isExhausted(attemptCount, job.max_attempts)) {
      await client.query(
        `UPDATE jobs SET status = 'DEAD', attempt_count = $2, locked_until = NULL WHERE id = $1`,
        [jobId, attemptCount],
      );
      await client.query(
        `INSERT INTO dead_letter_entries (job_id, queue_id, payload_snapshot, final_error, attempts_made)
         VALUES ($1, $2, $3, $4, $5)`,
        [jobId, job.queue_id, job.payload, error.message, attemptCount],
      );
      await bumpQueueStats(client, jobId, 'total_dead', null);
      broadcast('job.dead', { jobId, attempts: attemptCount, error: error.message });
      return { outcome: 'DEAD' as const, nextRunAt: null };
    }

    const policy: RetryPolicyRow = {
      strategy: job.strategy ?? 'EXPONENTIAL',
      base_delay_ms: job.base_delay_ms ?? 1000,
      max_delay_ms: job.max_delay_ms ?? 300000,
      jitter: job.jitter ?? true,
    };
    const delayMs = computeBackoffMs(attemptCount, {
      strategy: policy.strategy,
      baseDelayMs: policy.base_delay_ms,
      maxDelayMs: policy.max_delay_ms,
      jitter: policy.jitter,
    });

    const updated = await client.query(
      `UPDATE jobs
       SET status = 'QUEUED', attempt_count = $2, locked_until = NULL,
           next_run_at = now() + ($3 || ' milliseconds')::interval
       WHERE id = $1 RETURNING next_run_at`,
      [jobId, attemptCount, delayMs],
    );
    await bumpQueueStats(client, jobId, 'total_failed', null);
    broadcast('job.retry_scheduled', { jobId, attempt: attemptCount, nextRunAt: updated.rows[0].next_run_at });
    return { outcome: 'RETRY_SCHEDULED' as const, nextRunAt: updated.rows[0].next_run_at };
  });
}

async function bumpQueueStats(
  client: PoolClient,
  jobId: string,
  counterColumn: 'total_completed' | 'total_failed' | 'total_dead',
  durationMs: number | null,
) {
  const durationClause =
    durationMs !== null
      ? `avg_duration_ms = CASE WHEN avg_duration_ms IS NULL THEN $2::float
                                ELSE avg_duration_ms * 0.9 + $2::float * 0.1 END,`
      : '';
  await client.query(
    `UPDATE queue_stats SET
       ${counterColumn} = ${counterColumn} + 1,
       ${durationClause}
       updated_at = now()
     WHERE queue_id = (SELECT queue_id FROM jobs WHERE id = $1)`,
    durationMs !== null ? [jobId, durationMs] : [jobId],
  );
}

/**
 * Reaper: finds jobs whose claim lease expired without the worker
 * reporting completion or failure (crash, network partition, OOM-kill)
 * and returns them to QUEUED so another worker can pick them up. This
 * is what makes "at-least-once" execution hold even through worker
 * crashes, at the cost of jobs needing to be idempotent (see
 * docs/DESIGN_DECISIONS.md).
 */
export async function reapExpiredClaims(): Promise<number> {
  const result = await query(
    `UPDATE jobs
     SET status = 'QUEUED', claimed_by = NULL, claimed_at = NULL, locked_until = NULL
     WHERE status IN ('CLAIMED', 'RUNNING') AND locked_until < now()
     RETURNING id`,
  );
  return result.rowCount ?? 0;
}
