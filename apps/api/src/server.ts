import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { initSocketServer } from './realtime/socket.js';
import { startBackgroundJobs, stopBackgroundJobs } from './jobs/boss.js';

const app = createApp();
const server = http.createServer(app);

initSocketServer(server);

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Smart Parking API listening');
  startBackgroundJobs().catch((err) => {
    logger.error({ err }, 'Failed to start pg-boss background jobs');
  });
});

async function shutdown() {
  logger.info('Shutting down server...');
  await stopBackgroundJobs();
  server.close(() => process.exit(0));
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
