import { Router, Request, Response } from 'express';
import { pingDatabase } from '../prisma/client';
import { asyncHandler } from '../middleware/asyncHandler';
import { env } from '../config/env';

export const healthRouter = Router();

healthRouter.get(
  '/health',
  asyncHandler(async (_req: Request, res: Response) => {
    const dbPing = await pingDatabase();
    const memory = process.memoryUsage();

    const healthData = {
      status: dbPing.connected ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      environment: env.NODE_ENV,
      database: {
        status: dbPing.connected ? 'connected' : 'disconnected',
        latencyMs: dbPing.latencyMs,
        ...(dbPing.error ? { error: dbPing.error } : {}),
      },
      memory: {
        rssMb: Math.round(memory.rss / (1024 * 1024)),
        heapUsedMb: Math.round(memory.heapUsed / (1024 * 1024)),
      },
      nodeVersion: process.version,
    };

    if (!dbPing.connected) {
      return res.status(503).json(healthData);
    }

    return res.status(200).json(healthData);
  })
);
