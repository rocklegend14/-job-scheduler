import express from 'express';
import cors from 'cors';
import { errorHandler } from './middleware/errorHandler';
import authRoutes from './auth/auth.routes';
import projectsRoutes from './projects/projects.routes';
import queuesRoutes from './queues/queues.routes';
import jobsRoutes from './jobs/jobs.routes';
import dlqRoutes from './dlq/dlq.routes';
import metricsRoutes from './metrics/metrics.routes';

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (_req, res) => res.json({ status: 'ok', ts: new Date().toISOString() }));

  app.use('/api/auth', authRoutes);
  app.use('/api/projects', projectsRoutes);
  // Queues/jobs/DLQ are nested under a project for clean authorization
  // boundaries: every query below this point is naturally scoped by
  // project_id via the queue it belongs to.
  app.use('/api/projects/:projectId/queues', queuesRoutes);
  app.use('/api/projects/:projectId/queues/:queueId/jobs', jobsRoutes);
  app.use('/api/projects/:projectId/queues/:queueId/dlq', dlqRoutes);
  app.use('/api/metrics', metricsRoutes);

  app.use((req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
  });

  app.use(errorHandler);
  return app;
}
