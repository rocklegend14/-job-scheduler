import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './utils/logger';
import { initWebSocket } from './websocket/ws';
import { startSchedulerLoop } from './scheduler/schedulerLoop';

const app = createApp();
const server = http.createServer(app);

initWebSocket(server);
startSchedulerLoop();

server.listen(env.port, () => {
  logger.info('API server listening', { port: env.port, env: env.nodeEnv });
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
