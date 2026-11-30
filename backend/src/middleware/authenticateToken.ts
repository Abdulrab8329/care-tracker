import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { JwtUserPayload } from '../modules/auth/auth.types';

/**
 * Express middleware to verify Bearer JWT access token
 * and populate typed `req.user`.
 */
export function authenticateToken(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication token required',
        correlationId: req.correlationId,
      },
    });
    return;
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtUserPayload;

    if (!decoded.userId) {
      res.status(401).json({
        error: {
          code: 'INVALID_TOKEN_PAYLOAD',
          message: 'Malformed token payload',
          correlationId: req.correlationId,
        },
      });
      return;
    }

    req.user = {
      userId: decoded.userId,
      phoneE164: decoded.phoneE164 ?? null,
      email: decoded.email ?? null,
    };

    next();
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      res.status(401).json({
        error: {
          code: 'TOKEN_EXPIRED',
          message: 'Authentication token has expired',
          correlationId: req.correlationId,
        },
      });
      return;
    }

    res.status(401).json({
      error: {
        code: 'INVALID_TOKEN',
        message: 'Invalid authentication token',
        correlationId: req.correlationId,
      },
    });
  }
}
