import { Router } from 'express';
import { z } from 'zod';
import { asyncRoute } from '../middleware/errorHandler';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { createProject, getProject, listProjects } from './projects.service';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncRoute(async (req, res) => {
    res.json({ data: await listProjects(req.user!.organizationId) });
  }),
);

router.post(
  '/',
  validateBody(z.object({ name: z.string().min(2).max(120) })),
  asyncRoute(async (req, res) => {
    const project = await createProject(req.user!.organizationId, req.user!.userId, req.body.name);
    res.status(201).json(project);
  }),
);

router.get(
  '/:id',
  asyncRoute(async (req, res) => {
    res.json(await getProject(req.user!.organizationId, req.params.id));
  }),
);

export default router;
