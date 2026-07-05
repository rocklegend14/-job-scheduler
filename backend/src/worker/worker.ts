import os from 'os';
import { v4 as uuid } from 'uuid';
import { query } from '../config/db';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { claimJobs, completeExecution, failExecution, startExecution } from '../jobs/jobs.repository';
import { runHandler } from './executor';

const workerId = uuid();
const hostname = os.hostname();
let inFlight = 0;
let draining = false;

async function registerWorker() {
  const projectId = process.env.PROJECT_ID; // a worker belongs to exactly one project's API key
  await query(
    `INSERT INTO workers (id, project_id, hostname, pid, status, concurrency)
     VALUES ($1, $2, $3, $4, 'ONLINE', $5)`,
    [workerId, projectId, hostname, process.pid, env.workerConcurrency],
  );
  logger.info('Worker registered', { workerId, hostname, concurrency: env.workerConcurrency });
}

async function sendHeartbeat() {
  const mem = process.memoryUsage();
  await query(
    `UPDATE workers SET last_seen_at = now(), current_load = $2,
            status = $3
     WHERE id = $1`,
    [workerId, inFlight, draining ? 'DRAINING' : inFlight > 0 ? 'ONLINE' : 'IDLE'],
  );
  await query(
    `INSERT INTO worker_heartbeats (worker_id, cpu_pct, memory_mb, active_jobs)
     VALUES ($1, $2, $3, $4)`,
    [workerId, os.loadavg()[0], mem.rss / (1024 * 1024), inFlight],
  );
}

async function executeOne(job: { id: string; queue_id: string; name: string; payload: unknown; attempt_count: number }) {
  inFlight++;
  const start = Date.now();
  const executionId = await startExecution(job.id, workerId, job.attempt_count + 1);
  try {
    const result = await runHandler(job.name, job.payload);
    await completeExecution(executionId, job.id, Date.now() - start, result);
    logger.info('Job completed', { jobId: job.id, name: job.name, ms: Date.now() - start });
  } catch (err) {
    const outcome = await failExecution(executionId, job.id, Date.now() - start, err as Error);
    logger.warn('Job failed', {
      jobId: job.id,
      name: job.name,
      outcome: outcome.outcome,
      nextRunAt: outcome.nextRunAt,
      error: (err as Error).message,
    });
  } finally {
    inFlight--;
  }
}

async function pollLoop() {
  while (!draining) {
    const capacity = env.workerConcurrency - inFlight;
    if (capacity <= 0) {
      await sleep(env.workerPollIntervalMs);
      continue;
    }
    try {
      const jobs = await claimJobs(workerId, null, capacity, env.workerLeaseMs);
      if (jobs.length === 0) {
        await sleep(env.workerPollIntervalMs);
        continue;
      }
      // Fire-and-forget per job so we keep polling for more work
      // instead of waiting for this batch to finish (that's the
      // "executes concurrently" requirement).
      for (const job of jobs) {
        executeOne(job).catch((err) => logger.error('Unexpected executor error', { err: err.message }));
      }
    } catch (err) {
      logger.error('Poll loop error', { err: (err as Error).message });
      await sleep(env.workerPollIntervalMs);
    }
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function gracefulShutdown(signal: string) {
  logger.info('Shutdown signal received, draining', { signal, inFlight });
  draining = true;
  await query(`UPDATE workers SET status = 'DRAINING' WHERE id = $1`, [workerId]);

  const deadline = Date.now() + 30000;
  while (inFlight > 0 && Date.now() < deadline) {
    await sleep(250);
  }

  await query(`UPDATE workers SET status = 'OFFLINE' WHERE id = $1`, [workerId]);
  logger.info('Worker offline, exiting', { remainingInFlight: inFlight });
  process.exit(0);
}

async function main() {
  await registerWorker();
  const heartbeatTimer = setInterval(() => {
    sendHeartbeat().catch((err) => logger.error('Heartbeat failed', { err: err.message }));
  }, env.workerHeartbeatIntervalMs);

  process.on('SIGTERM', () => {
    clearInterval(heartbeatTimer);
    gracefulShutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    clearInterval(heartbeatTimer);
    gracefulShutdown('SIGINT');
  });

  await pollLoop();
}

main().catch((err) => {
  logger.error('Worker crashed', { err: err.message });
  process.exit(1);
});
