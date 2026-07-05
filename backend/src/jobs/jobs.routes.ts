import { Router } from 'express';
import { z } from 'zod';
import { asyncRoute } from '../middleware/errorHandler';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { parsePagination, paginated } from '../utils/pagination';
import { cancelJob, createBatch, createJob, getJob, listJobs, retryJob } from './jobs.service';

const router = Router({ mergeParams: true });
router.use(requireAuth);

const createJobSchema = z.object({
  name: z.string().min(1).max(200),
  payload: z.record(z.unknown()).default({}),
  type: z.enum(['IMMEDIATE', 'DELAYED', 'SCHEDULED', 'RECURRING', 'BATCH']).default('IMMEDIATE'),
  priority: z.number().int().optional(),
  maxAttempts: z.number().int().min(0).max(50).optional(),
  idempotencyKey: z.string().max(200).optional(),
  delaySeconds: z.number().int().positive().optional(),
  scheduledAt: z.string().datetime().optional(),
  cronExpression: z.string().optional(),
  timezone: z.string().optional(),
});

router.post(
  '/',
  validateBody(createJobSchema),
  asyncRoute(async (req, res) => {
    const job = await createJob({ queueId: req.params.queueId, ...req.body });
    res.status(201).json(job);
  }),
);

router.post(
  '/batch',
  validateBody(z.object({ name: z.string(), items: z.array(z.record(z.unknown())).min(1).max(10000) })),
  asyncRoute(async (req, res) => {
    const result = await createBatch(req.params.queueId, req.body.name, req.body.items);
    res.status(201).json(result);
  }),
);

router.get(
  '/',
  asyncRoute(async (req, res) => {
    const params = parsePagination(req.query as Record<string, unknown>);
    const { rows, total } = await listJobs(req.params.queueId, params, {
      status: req.query.status as string | undefined,
      type: req.query.type as string | undefined,
    });
    res.json(paginated(rows, total, params));
  }),
);

router.get(
  '/:jobId',
  asyncRoute(async (req, res) => {
    res.json(await getJob(req.params.jobId));
  }),
);

router.post(
  '/:jobId/retry',
  asyncRoute(async (req, res) => {
    res.json(await retryJob(req.params.jobId));
  }),
);

router.post(
  '/:jobId/cancel',
  asyncRoute(async (req, res) => {
    res.json(await cancelJob(req.params.jobId));
  }),
);

export default router;
