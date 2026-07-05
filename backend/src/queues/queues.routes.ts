import { Router } from 'express';
import { z } from 'zod';
import { asyncRoute } from '../middleware/errorHandler';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { parsePagination, paginated } from '../utils/pagination';
import {
  createQueue,
  getQueue,
  listQueues,
  setQueuePaused,
  updateQueueConfig,
} from './queues.service';

const router = Router({ mergeParams: true });
router.use(requireAuth);

const retryPolicySchema = z.object({
  strategy: z.enum(['FIXED', 'LINEAR', 'EXPONENTIAL']),
  maxAttempts: z.number().int().min(0).max(50),
  baseDelayMs: z.number().int().min(0),
  maxDelayMs: z.number().int().min(0),
  jitter: z.boolean().default(true),
});

const createQueueSchema = z.object({
  name: z.string().min(1).max(120),
  priority: z.number().int().optional(),
  concurrencyLimit: z.number().int().min(1).max(1000).optional(),
  retryPolicy: retryPolicySchema.optional(),
});

router.get(
  '/',
  asyncRoute(async (req, res) => {
    const params = parsePagination(req.query as Record<string, unknown>);
    const { rows, total } = await listQueues(req.params.projectId, params);
    res.json(paginated(rows, total, params));
  }),
);

router.post(
  '/',
  validateBody(createQueueSchema),
  asyncRoute(async (req, res) => {
    const queue = await createQueue({ projectId: req.params.projectId, ...req.body });
    res.status(201).json(queue);
  }),
);

router.get(
  '/:queueId',
  asyncRoute(async (req, res) => {
    res.json(await getQueue(req.params.queueId));
  }),
);

router.patch(
  '/:queueId',
  validateBody(z.object({ priority: z.number().int().optional(), concurrencyLimit: z.number().int().min(1).optional() })),
  asyncRoute(async (req, res) => {
    res.json(await updateQueueConfig(req.params.queueId, req.body));
  }),
);

router.post(
  '/:queueId/pause',
  asyncRoute(async (req, res) => {
    res.json(await setQueuePaused(req.params.queueId, true));
  }),
);

router.post(
  '/:queueId/resume',
  asyncRoute(async (req, res) => {
    res.json(await setQueuePaused(req.params.queueId, false));
  }),
);

export default router;
