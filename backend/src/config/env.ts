import 'dotenv/config';

function required(name: string, fallback?: string): string {
  const val = process.env[name] ?? fallback;
  if (val === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL', 'postgres://postgres:postgres@localhost:5432/job_scheduler'),
  jwtSecret: required('JWT_SECRET', 'dev-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '12h',

  // Worker process tuning
  workerPollIntervalMs: Number(process.env.WORKER_POLL_INTERVAL_MS ?? 1000),
  workerConcurrency: Number(process.env.WORKER_CONCURRENCY ?? 5),
  workerLeaseMs: Number(process.env.WORKER_LEASE_MS ?? 30000),
  workerHeartbeatIntervalMs: Number(process.env.WORKER_HEARTBEAT_INTERVAL_MS ?? 5000),

  // Scheduler loop (promotes delayed/scheduled/cron jobs -> QUEUED, reaps stuck jobs)
  schedulerTickMs: Number(process.env.SCHEDULER_TICK_MS ?? 1000),
};
