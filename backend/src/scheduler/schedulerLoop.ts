import { query, withTransaction } from '../config/db';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { nextCronFireTime } from '../utils/cron';
import { reapExpiredClaims } from '../jobs/jobs.repository';

/**
 * Promotes rows in `scheduled_jobs` whose fire_at has arrived: flips the
 * matching job to QUEUED and, if it's a RECURRING job, immediately
 * computes and inserts the *next* fire time so the cron keeps ticking
 * without ever needing to look back at a stale definition.
 */
async function promoteDueJobs(): Promise<number> {
  const due = await query(
    `SELECT sj.id AS scheduled_id, j.id AS job_id, j.type, j.cron_expression, j.timezone
     FROM scheduled_jobs sj
     JOIN jobs j ON j.id = sj.job_id
     WHERE sj.materialized = FALSE AND sj.fire_at <= now()
     LIMIT 500`,
  );

  for (const row of due.rows) {
    await withTransaction(async (client) => {
      await client.query(`UPDATE scheduled_jobs SET materialized = TRUE WHERE id = $1`, [row.scheduled_id]);
      await client.query(
        `UPDATE jobs SET status = 'QUEUED', next_run_at = now() WHERE id = $1 AND status = 'SCHEDULED'`,
        [row.job_id],
      );

      if (row.type === 'RECURRING' && row.cron_expression) {
        const next = nextCronFireTime(row.cron_expression, new Date(), row.timezone ?? 'UTC');
        // Recurring jobs need a *new* job row per firing so execution
        // history/logs stay per-firing instead of overwriting the same
        // row every time the cron ticks.
        const clone = await client.query(
          `INSERT INTO jobs (queue_id, type, name, payload, status, priority, max_attempts,
                              cron_expression, timezone, next_run_at)
           SELECT queue_id, type, name, payload, 'SCHEDULED', priority, max_attempts,
                  cron_expression, timezone, $2
           FROM jobs WHERE id = $1
           RETURNING id`,
          [row.job_id, next],
        );
        await client.query(`INSERT INTO scheduled_jobs (job_id, fire_at) VALUES ($1, $2)`, [
          clone.rows[0].id,
          next,
        ]);
      }
    });
  }
  return due.rowCount ?? 0;
}

let running = false;

export async function schedulerTick() {
  if (running) return; // guards against overlap if a tick takes longer than the interval
  running = true;
  try {
    const promoted = await promoteDueJobs();
    const reaped = await reapExpiredClaims();
    if (promoted || reaped) {
      logger.debug('Scheduler tick', { promoted, reaped });
    }
  } catch (err) {
    logger.error('Scheduler tick failed', { err: (err as Error).message });
  } finally {
    running = false;
  }
}

export function startSchedulerLoop() {
  logger.info('Scheduler loop started', { intervalMs: env.schedulerTickMs });
  setInterval(schedulerTick, env.schedulerTickMs);
}
