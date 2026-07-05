import { Router } from 'express';
import { query } from '../config/db';
import { asyncRoute, notFound } from '../middleware/errorHandler';
import { requireAuth } from '../middleware/auth';
import { parsePagination, paginated } from '../utils/pagination';

const router = Router({ mergeParams: true });
router.use(requireAuth);

router.get(
  '/',
  asyncRoute(async (req, res) => {
    const params = parsePagination(req.query as Record<string, unknown>);
    const [rows, count] = await Promise.all([
      query(
        `SELECT d.*, j.name AS job_name FROM dead_letter_entries d
         JOIN jobs j ON j.id = d.job_id
         WHERE d.queue_id = $1 AND d.replayed_at IS NULL
         ORDER BY d.moved_at DESC LIMIT $2 OFFSET $3`,
        [req.params.queueId, params.pageSize, params.offset],
      ),
      query(
        `SELECT count(*) FROM dead_letter_entries WHERE queue_id = $1 AND replayed_at IS NULL`,
        [req.params.queueId],
      ),
    ]);
    res.json(paginated(rows.rows, Number(count.rows[0].count), params));
  }),
);

// Replays a DLQ entry: re-queues the original job and marks the DLQ
// entry as replayed (kept, not deleted — it's the audit trail).
router.post(
  '/:entryId/replay',
  asyncRoute(async (req, res) => {
    const entry = await query(`SELECT * FROM dead_letter_entries WHERE id = $1`, [req.params.entryId]);
    if (!entry.rowCount) throw notFound('Dead letter entry');

    await query(
      `UPDATE jobs SET status = 'QUEUED', attempt_count = 0, next_run_at = now(), locked_until = NULL
       WHERE id = $1`,
      [entry.rows[0].job_id],
    );
    const updated = await query(
      `UPDATE dead_letter_entries SET replayed_at = now(), replayed_by = $2 WHERE id = $1 RETURNING *`,
      [req.params.entryId, req.user!.userId],
    );
    res.json(updated.rows[0]);
  }),
);

export default router;
