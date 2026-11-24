import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

export function correlationId(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const existingId = req.headers['x-request-id'];
  const requestId =
    typeof existingId === 'string' && existingId.trim().length > 0
      ? existingId.trim()
      : crypto.randomUUID();

  // Attach to request object for logger and handlers
  (req as any).id = requestId;

  // Set response header
  res.setHeader('X-Request-ID', requestId);

  next();
}
