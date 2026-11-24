import { PrismaClient } from '@prisma/client';
import { logger } from '../config/logger';

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  global.__prisma ||
  new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['error', 'warn']
        : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  global.__prisma = prisma;
}

export interface DatabasePingResult {
  connected: boolean;
  latencyMs?: number;
  error?: string;
}

/**
 * Performs a lightweight health check query on PostgreSQL.
 * Does not throw; returns health status and latency.
 */
export async function pingDatabase(): Promise<DatabasePingResult> {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return {
      connected: true,
      latencyMs: Date.now() - start,
    };
  } catch (err: any) {
    logger.warn({ err: err.message }, 'Database ping check failed');
    return {
      connected: false,
      error: err.message || 'Unable to connect to database',
    };
  }
}
