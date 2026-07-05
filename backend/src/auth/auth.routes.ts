import { Router } from 'express';
import { z } from 'zod';
import { asyncRoute } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import { login, registerOrgAndOwner } from './auth.service';

const router = Router();

const registerSchema = z.object({
  organizationName: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post(
  '/register',
  validateBody(registerSchema),
  asyncRoute(async (req, res) => {
    const result = await registerOrgAndOwner(req.body);
    res.status(201).json(result);
  }),
);

router.post(
  '/login',
  validateBody(loginSchema),
  asyncRoute(async (req, res) => {
    const result = await login(req.body.email, req.body.password);
    res.json(result);
  }),
);

export default router;
