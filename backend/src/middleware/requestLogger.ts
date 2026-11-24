import { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger';

export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const start = Date.now();
  const requestId = (req as any).id || req.headers['x-request-id'];

  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const statusCode = res.statusCode;

    const logData = {
      requestId,
      method: req.method,
      url: req.originalUrl,
      statusCode,
      durationMs,
      userAgent: req.headers['user-agent'],
    };

    if (statusCode >= 500) {
      logger.error(logData, 'HTTP Request completed with server error');
    } else if (statusCode >= 400) {
      logger.warn(logData, 'HTTP Request completed with client error');
    } else {
      logger.info(logData, 'HTTP Request completed');
    }
  });

  next();
}
