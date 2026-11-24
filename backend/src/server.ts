import http from 'http';
import { app } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma, pingDatabase } from './prisma/client';

const server = http.createServer(app);

server.listen(env.PORT, '0.0.0.0', async () => {
  logger.info(
    `🚀 CareTracker Backend API running on http://0.0.0.0:${env.PORT} [${env.NODE_ENV}]`
  );
  logger.info(`🔍 Health check available at: http://localhost:${env.PORT}/v1/health`);

  // Initial non-blocking connectivity check
  const dbStatus = await pingDatabase();
  if (dbStatus.connected) {
    logger.info(`✅ PostgreSQL Database connected (${dbStatus.latencyMs}ms)`);
  } else {
    logger.warn(
      `⚠️ PostgreSQL Database not connected yet: ${dbStatus.error}. Server running in degraded mode.`
    );
  }
});

// Graceful shutdown handling
let isShuttingDown = false;

async function handleShutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  server.close(async () => {
    logger.info('HTTP server closed.');
    try {
      await prisma.$disconnect();
      logger.info('Prisma disconnected.');
      process.exit(0);
    } catch (err: any) {
      logger.error({ err: err.message }, 'Error during Prisma disconnect');
      process.exit(1);
    }
  });

  // Force exit after 10 seconds if graceful shutdown hangs
  setTimeout(() => {
    logger.error('Forced shutdown: connections did not close in time.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

export { server };
