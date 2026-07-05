import { Router } from 'express';
import { query } from '../config/db';
import { asyncRoute } from '../middleware/errorHandler';
import { requireAuth } from '../middleware/auth';

const router = Router({ mergeParams: true });
router.use(requireAuth);

// Overall project health snapshot for the dashboard's top row of cards.
router.get(
  '/projects/:projectId/overview',
  asyncRoute(async (req, res) => {
    const [queues, jobs, workers] = await Promise.all([
      query(
        `SELECT count(*) FILTER (WHERE NOT is_paused) AS active,
                count(*) FILTER (WHERE is_paused) AS paused
         FROM queues WHERE project_id = $1`,
        [req.params.projectId],
      ),
      query(
        `SELECT j.status, count(*) FROM jobs j
         JOIN queues q ON q.id = j.queue_id
         WHERE q.project_id = $1
         GROUP BY j.status`,
        [req.params.projectId],
      ),
      query(
        `SELECT status, count(*) FROM workers WHERE project_id = $1 GROUP BY status`,
        [req.params.projectId],
      ),
    ]);
    res.json({
      queues: queues.rows[0],
      jobsByStatus: Object.fromEntries(jobs.rows.map((r) => [r.status, Number(r.count)])),
      workersByStatus: Object.fromEntries(workers.rows.map((r) => [r.status, Number(r.count)])),
    });
  }),
);

// Throughput time series (jobs completed/failed per minute, last N minutes)
// for the dashboard chart. Bucketed with date_trunc so it stays cheap
// even as job_executions grows into the millions.
router.get(
  '/projects/:projectId/throughput',
  asyncRoute(async (req, res) => {
    const minutes = Math.min(1440, Number(req.query.minutes ?? 60));
    const result = await query(
      `SELECT date_trunc('minute', e.finished_at) AS bucket,
              count(*) FILTER (WHERE e.status = 'SUCCEEDED') AS completed,
              count(*) FILTER (WHERE e.status = 'FAILED') AS failed
       FROM job_executions e
       JOIN jobs j ON j.id = e.job_id
       JOIN queues q ON q.id = j.queue_id
       WHERE q.project_id = $1 AND e.finished_at > now() - ($2 || ' minutes')::interval
       GROUP BY bucket ORDER BY bucket`,
      [req.params.projectId, minutes],
    );
    res.json({ data: result.rows });
  }),
);

router.get(
  '/projects/:projectId/workers',
  asyncRoute(async (req, res) => {
    const result = await query(
      `SELECT w.*, hb.reported_at AS last_heartbeat, hb.cpu_pct, hb.memory_mb
       FROM workers w
       LEFT JOIN LATERAL (
         SELECT * FROM worker_heartbeats h WHERE h.worker_id = w.id ORDER BY reported_at DESC LIMIT 1
       ) hb ON true
       WHERE w.project_id = $1 ORDER BY w.last_seen_at DESC`,
      [req.params.projectId],
    );
    res.json({ data: result.rows });
  }),
);

export default router;
