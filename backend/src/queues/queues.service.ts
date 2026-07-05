import { query, withTransaction } from '../config/db';
import { conflict, notFound } from '../middleware/errorHandler';
import { PageParams } from '../utils/pagination';

interface CreateQueueInput {
  projectId: string;
  name: string;
  priority?: number;
  concurrencyLimit?: number;
  retryPolicy?: {
    strategy: 'FIXED' | 'LINEAR' | 'EXPONENTIAL';
    maxAttempts: number;
    baseDelayMs: number;
    maxDelayMs: number;
    jitter: boolean;
  };
}

export async function createQueue(input: CreateQueueInput) {
  return withTransaction(async (client) => {
    let retryPolicyId: string | null = null;
    if (input.retryPolicy) {
      const rp = await client.query(
        `INSERT INTO retry_policies (project_id, name, strategy, max_attempts, base_delay_ms, max_delay_ms, jitter)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          input.projectId,
          `${input.name}-policy`,
          input.retryPolicy.strategy,
          input.retryPolicy.maxAttempts,
          input.retryPolicy.baseDelayMs,
          input.retryPolicy.maxDelayMs,
          input.retryPolicy.jitter,
        ],
      );
      retryPolicyId = rp.rows[0].id;
    }

    const existing = await client.query(
      `SELECT id FROM queues WHERE project_id = $1 AND name = $2`,
      [input.projectId, input.name],
    );
    if (existing.rowCount) throw conflict(`Queue "${input.name}" already exists in this project`);

    const queue = await client.query(
      `INSERT INTO queues (project_id, name, priority, concurrency_limit, retry_policy_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [input.projectId, input.name, input.priority ?? 0, input.concurrencyLimit ?? 5, retryPolicyId],
    );
    await client.query(`INSERT INTO queue_stats (queue_id) VALUES ($1)`, [queue.rows[0].id]);
    return queue.rows[0];
  });
}

export async function listQueues(projectId: string, params: PageParams) {
  const [rows, count] = await Promise.all([
    query(
      `SELECT q.*, s.total_queued, s.total_running, s.total_completed, s.total_failed, s.total_dead, s.avg_duration_ms
       FROM queues q LEFT JOIN queue_stats s ON s.queue_id = q.id
       WHERE q.project_id = $1
       ORDER BY q.priority DESC, q.created_at
       LIMIT $2 OFFSET $3`,
      [projectId, params.pageSize, params.offset],
    ),
    query(`SELECT count(*) FROM queues WHERE project_id = $1`, [projectId]),
  ]);
  return { rows: rows.rows, total: Number(count.rows[0].count) };
}

export async function getQueue(queueId: string) {
  const result = await query(
    `SELECT q.*, s.total_queued, s.total_running, s.total_completed, s.total_failed, s.total_dead, s.avg_duration_ms,
            rp.strategy AS retry_strategy, rp.max_attempts, rp.base_delay_ms, rp.max_delay_ms, rp.jitter
     FROM queues q
     LEFT JOIN queue_stats s ON s.queue_id = q.id
     LEFT JOIN retry_policies rp ON rp.id = q.retry_policy_id
     WHERE q.id = $1`,
    [queueId],
  );
  if (!result.rowCount) throw notFound('Queue');
  return result.rows[0];
}

export async function setQueuePaused(queueId: string, paused: boolean) {
  const result = await query(
    `UPDATE queues SET is_paused = $2 WHERE id = $1 RETURNING *`,
    [queueId, paused],
  );
  if (!result.rowCount) throw notFound('Queue');
  return result.rows[0];
}

export async function updateQueueConfig(
  queueId: string,
  patch: { priority?: number; concurrencyLimit?: number },
) {
  const result = await query(
    `UPDATE queues SET
       priority = COALESCE($2, priority),
       concurrency_limit = COALESCE($3, concurrency_limit)
     WHERE id = $1 RETURNING *`,
    [queueId, patch.priority, patch.concurrencyLimit],
  );
  if (!result.rowCount) throw notFound('Queue');
  return result.rows[0];
}
