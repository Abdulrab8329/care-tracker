import { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger';
import { env } from '../config/env';

/**
 * 404 Route Not Found handler
 */
export function notFoundHandler(req: Request, res: Response): void {
  const requestId = (req as any).id || req.headers['x-request-id'];

  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Endpoint not found: ${req.method} ${req.originalUrl}`,
      requestId,
    },
  });
}

/**
 * Centralized Error Handler
 */
export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  let statusCode = err.status || err.statusCode || 500;
  let code = err.code || (statusCode === 500 ? 'INTERNAL_SERVER_ERROR' : 'BAD_REQUEST');
  let message = err.message || 'Internal Server Error';
  let details = err.details;

  // Handle Zod Schema Validation Errors
  if (err.name === 'ZodError' && err.issues) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = err.issues.map((i: any) => `${i.path.join('.')}: ${i.message}`).join('; ');
    details = err.issues;
  }

  const requestId = (req as any).id || (req as any).correlationId || req.headers['x-request-id'];

  logger.error(
    {
      err: {
        message: err.message,
        stack: err.stack,
        code: err.code,
      },
      requestId,
      method: req.method,
      url: req.originalUrl,
    },
    'Unhandled request error'
  );

  const finalMessage =
    statusCode === 500 && env.NODE_ENV === 'production'
      ? 'An unexpected internal server error occurred'
      : message;

  res.status(statusCode).json({
    error: {
      code,
      message: finalMessage,
      requestId,
      ...(env.NODE_ENV !== 'production' && details ? { details } : {}),
    },
  });
}
